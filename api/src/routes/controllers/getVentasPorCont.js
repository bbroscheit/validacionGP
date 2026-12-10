const { getGpPoolEcobahia, getGpPoolEcosistemas, getGpPoolEcoportatiles, getGpPoolBaxpa, getGpPoolCylius, getGpPoolChile, getGpPoolBasani, sql } = require('../../config/gpPool');
const { getOverridesMap } = require('../../services/clasificacionOverrides');
const { esNotaCreditoSist2 } = require('../../services/sist2Ventas');

const POOLS = { ecobahia: getGpPoolEcobahia, ecosistemas: getGpPoolEcosistemas, ecoportatiles: getGpPoolEcoportatiles, baxpa: getGpPoolBaxpa, cylius: getGpPoolCylius, chile: getGpPoolChile, basani: getGpPoolBasani };

// Reporte - Ventas por Cont: igual que Ventas por sucursal/provincia, pero agrupa
// SOP30200 por H.ADDRESS1 en vez de PHONE3/STATE. "Cont" no es la dirección fiscal del
// cliente (verificado contra PRD08 real: sobre 500 facturas recientes, 0% coincide con
// la dirección "FISCAL" de RM00102) - es la dirección de obra/entrega cargada en cada
// pedido, que en la mayoría de los casos (72% de la muestra) es un texto libre distinto
// por comprobante, y el resto suele repetir la dirección "DOMICILIO" del cliente.
// Mismo signo invertido en notas de crédito (H.SOPTYPE = 4) y mismo criterio de
// Neto/Impuestos/Total que el resto de los reportes de Ventas - ver getVentasPorSucursal.js.
// Filtra solo los comprobantes cuyo Cont mencione alguna de LOCALIDADES_INCLUIDAS
// (ver coincideLocalidadIncluida más abajo).
const SIN_DIRECCION = 'En Blanco';
const MAX_ROWS = 100000;

// Estas localidades llegan escritas de formas muy distintas en ADDRESS1
// (mayúsculas/minúsculas, espacios de más, con o sin acento), así que se comparan
// normalizadas (sin espacios, sin acentos, en minúsculas) en vez de con un LIKE exacto.
const LOCALIDADES_INCLUIDAS = ['punta alta', 'puerto rosales', 'puerto belgrano', 'pago chico', 'oiltanking', 'terminal maritima'];

const normalizar = (str) =>
  (str || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

const LOCALIDADES_INCLUIDAS_NORM = LOCALIDADES_INCLUIDAS.map(normalizar);

const coincideLocalidadIncluida = (cont) => {
  const contNorm = normalizar(cont);
  return LOCALIDADES_INCLUIDAS_NORM.some((loc) => contNorm.includes(loc));
};

const getVentasPorCont = async ({ fechaDesde, fechaHasta, soloConP = true, empresa = 'ecobahia' }) => {
  if (!fechaDesde || !fechaHasta) {
    throw new Error('fechaDesde y fechaHasta son requeridos');
  }

  const getPool = POOLS[empresa];
  if (!getPool) throw new Error(`Empresa desconocida: "${empresa}"`);
  const pool = await getPool();
  const soloConPBool = soloConP === false || soloConP === 'false' ? false : true;
  // Basani (PRD01): facturas de exportación (DOCID "FV E"/"NC E"/"ND E") no llevan la
  // "P" de comprobante fiscal porque no pasan por ARCA - ver detalle en getVentas.js.
  const condicionExportBasani = empresa === 'basani' ? " OR H.SOPNUMBE LIKE '__ E%'" : '';

  const bindFilters = (request) => {
    request.input('fechaDesde', sql.DateTime, new Date(fechaDesde));
    request.input('fechaHasta', sql.DateTime, new Date(fechaHasta));
    request.input('soloConP', sql.Bit, soloConPBool);
    return request;
  };

  const countRequest = bindFilters(pool.request());
  const count = await countRequest.query(`
    SELECT COUNT(*) AS total
    FROM SOP30200 AS H
    WHERE
      H.DOCDATE >= @fechaDesde
      AND H.DOCDATE <= @fechaHasta
      AND (@soloConP = 0 OR H.SOPNUMBE LIKE '%P%'${condicionExportBasani})
      AND ISNULL(H.VOIDSTTS, 0) = 0 -- excluye comprobantes anulados en GP (no son ventas reales)
  `);
  const totalCount = count.recordset[0].total;

  const [detalle, overridesMap] = await Promise.all([
    bindFilters(pool.request()).query(`
      SELECT TOP (${MAX_ROWS})
        NULLIF(LTRIM(RTRIM(H.ADDRESS1)), '') AS ADDRESS1,
        NULLIF(LTRIM(RTRIM(H.CITY)), '') AS CITY,
        LTRIM(RTRIM(H.SOPNUMBE)) AS Comprobante,
        H.SOPTYPE,
        H.DOCDATE,
        LTRIM(RTRIM(H.CUSTNMBR)) AS Cliente,
        LTRIM(RTRIM(C.CUSTNAME)) AS NombreCliente,
        ISNULL(H.SUBTOTAL, 0) AS SUBTOTAL,
        ISNULL(H.TAXAMNT, 0) AS TAXAMNT,
        ISNULL(H.BCKTXAMT, 0) AS BCKTXAMT
      FROM SOP30200 AS H
      LEFT JOIN RM00101 AS C ON C.CUSTNMBR = H.CUSTNMBR
      WHERE
        H.DOCDATE >= @fechaDesde
        AND H.DOCDATE <= @fechaHasta
        AND (@soloConP = 0 OR H.SOPNUMBE LIKE '%P%'${condicionExportBasani})
        AND ISNULL(H.VOIDSTTS, 0) = 0
      ORDER BY H.DOCDATE ASC
    `),
    getOverridesMap({ empresa, tipo: 'cont' }),
  ]);

  const base = detalle.recordset.map((row) => {
    const signo = esNotaCreditoSist2(row.SOPTYPE) ? -1 : 1;
    const neto = signo * (row.SUBTOTAL - row.BCKTXAMT);
    const impuestos = signo * (row.TAXAMNT + row.BCKTXAMT);
    const override = overridesMap.get(row.Comprobante);
    return {
      Cont: override || row.ADDRESS1 || SIN_DIRECCION,
      Localidad: row.CITY || '',
      Comprobante: row.Comprobante,
      DOCDATE: row.DOCDATE,
      Cliente: row.Cliente,
      NombreCliente: row.NombreCliente,
      Editado: !!override,
      Neto: neto,
      Impuestos: impuestos,
      Total: neto + impuestos,
    };
  });

  const baseFiltrada = base.filter((row) => coincideLocalidadIncluida(row.Cont));
  const baseResto = base.filter((row) => !coincideLocalidadIncluida(row.Cont));

  const agruparPorCont = (filas) => {
    const agrupado = new Map();
    filas.forEach((row) => {
      if (!agrupado.has(row.Cont)) {
        agrupado.set(row.Cont, { Cont: row.Cont, clientes: new Set(), CantidadComprobantes: 0, Neto: 0, Impuestos: 0, Total: 0 });
      }
      const grupo = agrupado.get(row.Cont);
      if (row.NombreCliente) grupo.clientes.add(row.NombreCliente);
      grupo.CantidadComprobantes += 1;
      grupo.Neto += row.Neto;
      grupo.Impuestos += row.Impuestos;
      grupo.Total += row.Total;
    });

    const rows = [...agrupado.values()]
      .map(({ clientes, ...grupo }) => ({ ...grupo, NombreCliente: [...clientes].sort().join(', ') }))
      .sort((a, b) => a.Cont.localeCompare(b.Cont));

    const totalComprobantes = rows.reduce((acc, row) => acc + row.CantidadComprobantes, 0);
    const totalNeto = rows.reduce((acc, row) => acc + row.Neto, 0);
    const totalImpuestos = rows.reduce((acc, row) => acc + row.Impuestos, 0);
    const totalGeneral = totalNeto + totalImpuestos;

    return { base: filas, rows, totalComprobantes, totalNeto, totalImpuestos, totalGeneral };
  };

  const zona = agruparPorCont(baseFiltrada);
  const demas = agruparPorCont(baseResto);

  const baseColumns = ['Cont', 'Localidad', 'Comprobante', 'DOCDATE', 'Cliente', 'NombreCliente', 'Editado', 'Neto', 'Impuestos', 'Total'];
  const columns = ['Cont', 'NombreCliente', 'CantidadComprobantes', 'Neto', 'Impuestos', 'Total'];

  return {
    totalCount,
    truncated: totalCount > MAX_ROWS,
    baseColumns,
    columns,
    zona,
    demas,
    // Suma de ambos cuadros: debe coincidir con el total de IVA Ventas (Libro IVA Digital)
    // del mismo rango y filtro, porque entre "zona" y "demas" se cubre el 100% de base.
    totalComprobantesTotal: zona.totalComprobantes + demas.totalComprobantes,
    totalNetoTotal: zona.totalNeto + demas.totalNeto,
    totalImpuestosTotal: zona.totalImpuestos + demas.totalImpuestos,
    totalGeneralTotal: zona.totalGeneral + demas.totalGeneral,
  };
};

module.exports = getVentasPorCont;
