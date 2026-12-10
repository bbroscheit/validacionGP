const validacionRouter = require('express').Router();

const getVentas = require('./controllers/getVentas.js');
const getCompras = require('./controllers/getCompras.js');
const getGastos = require('./controllers/getGastos.js');
const getOpb = require('./controllers/getOpb.js');
const getVentasPorSucursal = require('./controllers/getVentasPorSucursal.js');
const getVentasPorProvincia = require('./controllers/getVentasPorProvincia.js');
const getVentasPorCont = require('./controllers/getVentasPorCont.js');
const getVentasPorSucursalCuenta = require('./controllers/getVentasPorSucursalCuenta.js');
const getAsientoVentas = require('./controllers/getAsientoVentas.js');
const getSucursalesVentas = require('./controllers/getSucursalesVentas.js');
const getVentasPorCategoriaContribuyente = require('./controllers/getVentasPorCategoriaContribuyente.js');
const getComprasPorSucursal = require('./controllers/getComprasPorSucursal.js');
const getComprasPorSucursalCuenta = require('./controllers/getComprasPorSucursalCuenta.js');
const getAsientoCompras = require('./controllers/getAsientoCompras.js');
const getSucursalesCompras = require('./controllers/getSucursalesCompras.js');
const getComprasPorCategoriaContribuyente = require('./controllers/getComprasPorCategoriaContribuyente.js');
const getLibroIvaDigitalResumen = require('./controllers/getLibroIvaDigitalResumen.js');
const getLibroIvaDigitalExport = require('./controllers/getLibroIvaDigitalExport.js');
const getCobranzasSist2 = require('./controllers/getCobranzasSist2.js');
const getClientesSist2 = require('./controllers/getClientesSist2.js');
const getCuentaCorrienteSist2 = require('./controllers/getCuentaCorrienteSist2.js');
const getClientesVentas = require('./controllers/getClientesVentas.js');
const getCuentaCorrienteCliente = require('./controllers/getCuentaCorrienteCliente.js');
const getProveedoresCompras = require('./controllers/getProveedoresCompras.js');
const getCuentaCorrienteProveedor = require('./controllers/getCuentaCorrienteProveedor.js');
const { putOverrideClasificacion, deleteOverrideClasificacion } = require('./controllers/overridesClasificacion.js');
const { subirMovimientos, listarMovimientos, actualizarNumeroManual, actualizarReciboCreado, actualizarRetencion } = require('../services/movimientosBanco.js');
const bloquearSiRestringido = require('../middlewares/bloquearSiRestringido.js');
const soloEcobahia = require('../middlewares/soloEcobahia.js');

// Emprendimiento (base de GP) efectivo para esta request: si el usuario logueado es de
// cualquier emprendimiento que no sea Ecobahia (Ecosistemas Patagónicos, Ecoportatiles, o
// lo que elija un usuario de Gerencia), SIEMPRE se fuerza ese valor del lado del servidor
// sin importar qué mande el cliente - así ninguna request puede terminar pegándole a la
// base de otra compañía. Para usuarios de Ecobahia se preserva el comportamiento de
// siempre: el cliente puede elegir 'ecobahia'/'sist2' donde ya existía esa opción (query
// ?empresa=...), o se usa 'ecobahia' por default donde nunca existió esa opción.
const resolverEmpresa = (req) => (req.emprendimiento !== 'ecobahia' ? req.emprendimiento : (req.query.empresa || 'ecobahia'));

// Endpoint 1 - Ventas: SOP30200/SOP30300 filtrado por sucursal y fechas
// Bloqueado para usuarios restringidos por sucursal (services/autorizacion.js): esta
// base no calcula una Sucursal confiable por fila para Ecobahia (LOCNCODE no sirve, ver
// comentario en getVentas.js), no hay forma segura de filtrarla.
validacionRouter.get('/ventas', bloquearSiRestringido, async (req, res) => {
  try {
    const { sucursal, fechaDesde, fechaHasta, soloConP } = req.query;
    const data = await getVentas({ sucursal, fechaDesde, fechaHasta, soloConP, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /ventas', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Endpoint 2 - Compras: PM30200/PM10000 filtrando solo facturas
// Bloqueado para usuarios restringidos: no tiene dimensión de zona/sucursal (ver
// getComprasPorSucursal.js - la zona solo se puede resolver vía GL20000/AATransactions).
validacionRouter.get('/compras', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta } = req.query;
    const data = await getCompras({ fechaDesde, fechaHasta, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /compras', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Endpoint 3 - Gastos (GL): GL20000/GL00100 filtrado por rango de cuentas de gastos
validacionRouter.get('/gastos', async (req, res) => {
  try {
    const { cuentaDesde, cuentaHasta, fechaDesde, fechaHasta } = req.query;
    const data = await getGastos({ cuentaDesde, cuentaHasta, fechaDesde, fechaHasta, empresa: resolverEmpresa(req), sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /gastos', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Endpoint 4 - OPB: GL20000 aislando órdenes de pago varias sin factura
// Bloqueado para usuarios restringidos: sin dimensión de sucursal/zona.
validacionRouter.get('/opb', bloquearSiRestringido, async (req, res) => {
  try {
    const { cuentaDesde, cuentaHasta, fechaDesde, fechaHasta, referencia, sourcdoc } = req.query;
    const data = await getOpb({ cuentaDesde, cuentaHasta, fechaDesde, fechaHasta, referencia, sourcdoc, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /opb', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte 1 - Ventas por sucursal: SOP30200 agrupado por sucursal, monto facturado neto
validacionRouter.get('/reportes/ventas-por-sucursal', async (req, res) => {
  try {
    const { fechaDesde, fechaHasta, soloConP } = req.query;
    const data = await getVentasPorSucursal({ fechaDesde, fechaHasta, soloConP, empresa: resolverEmpresa(req), sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/ventas-por-sucursal', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Ventas por provincia: SOP30200 agrupado por STATE, monto facturado neto
// (misma lógica que ventas-por-sucursal). No existe para sist2.
// Bloqueado para usuarios restringidos: la Provincia no es lo mismo que la Sucursal del
// usuario (una misma provincia puede tener ventas de varias sucursales), no hay una
// forma segura de acotarlo a "su" sucursal.
validacionRouter.get('/reportes/ventas-por-provincia', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta, soloConP } = req.query;
    const data = await getVentasPorProvincia({ fechaDesde, fechaHasta, soloConP, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/ventas-por-provincia', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Ventas por Cont: SOP30200 agrupado por ADDRESS1 (dirección de obra/entrega
// cargada en el pedido - no la dirección fiscal del cliente, ver getVentasPorCont.js).
// No existe para sist2 (igual que ventas-por-provincia).
// Bloqueado para usuarios restringidos: mismo motivo que ventas-por-provincia, una misma
// dirección de obra no está atada a una sola sucursal de forma confiable.
validacionRouter.get('/reportes/ventas-por-cont', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta, soloConP } = req.query;
    const data = await getVentasPorCont({ fechaDesde, fechaHasta, soloConP, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/ventas-por-cont', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Ventas por sucursal y cuenta contable: GL20000 (SOURCDOC=SJ) agrupado por
// sucursal y cuenta, excluyendo la cuenta de deudores por ventas
validacionRouter.get('/reportes/ventas-por-sucursal-cuenta', async (req, res) => {
  try {
    const { fechaDesde, fechaHasta, soloConP } = req.query;
    const data = await getVentasPorSucursalCuenta({ fechaDesde, fechaHasta, soloConP, empresa: resolverEmpresa(req), sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/ventas-por-sucursal-cuenta', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Asiento contable de ventas (resumen Debe/Haber), opcionalmente por sucursal
validacionRouter.get('/reportes/asiento-ventas', async (req, res) => {
  try {
    const { fechaDesde, fechaHasta, sucursal, soloConP } = req.query;
    const data = await getAsientoVentas({ fechaDesde, fechaHasta, sucursal, soloConP, empresa: resolverEmpresa(req), sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/asiento-ventas', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Lista de sucursales para poblar el selector de los reportes de ventas
validacionRouter.get('/reportes/sucursales-ventas', async (req, res) => {
  try {
    const data = await getSucursalesVentas({ empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/sucursales-ventas', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Ventas por categoría de cuenta (USERDEF2) y tipo de contribuyente
// Bloqueado para usuarios restringidos: sin dimensión de sucursal.
validacionRouter.get('/reportes/ventas-categoria-contribuyente', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta, soloConP } = req.query;
    const data = await getVentasPorCategoriaContribuyente({ fechaDesde, fechaHasta, soloConP, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/ventas-categoria-contribuyente', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Compras por sucursal: GL20000 (SOURCDOC=PMTRX/PMVVR) agrupado por zona de
// Contabilidad Analítica (AATransactions), normalizando la descripción de zona
validacionRouter.get('/reportes/compras-por-sucursal', async (req, res) => {
  try {
    const { fechaDesde, fechaHasta } = req.query;
    const data = await getComprasPorSucursal({ fechaDesde, fechaHasta, empresa: resolverEmpresa(req), sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/compras-por-sucursal', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Compras por sucursal y cuenta contable: todas las cuentas de GL20000
// (SOURCDOC=PMTRX/PMVVR), sin excluir nada por SQL - el control queda en los checkbox
validacionRouter.get('/reportes/compras-por-sucursal-cuenta', async (req, res) => {
  try {
    const { fechaDesde, fechaHasta } = req.query;
    const data = await getComprasPorSucursalCuenta({ fechaDesde, fechaHasta, empresa: resolverEmpresa(req), sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/compras-por-sucursal-cuenta', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Asiento contable de compras (resumen Debe/Haber), opcionalmente por sucursal
// Bloqueado para usuarios restringidos: el filtro por sucursal está deshabilitado en
// este reporte (comentado desde antes de este feature), no hay forma de acotarlo.
validacionRouter.get('/reportes/asiento-compras', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta /* , sucursal */ } = req.query;
    const data = await getAsientoCompras({ fechaDesde, fechaHasta, empresa: resolverEmpresa(req) /* , sucursal */ });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/asiento-compras', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Lista de sucursales (zona) para poblar el selector de los reportes de compras
validacionRouter.get('/reportes/sucursales-compras', async (req, res) => {
  try {
    const data = await getSucursalesCompras({ empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/sucursales-compras', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Compras por categoría de cuenta (USERDEF2) y tipo de contribuyente del proveedor
// Bloqueado para usuarios restringidos: sin dimensión de sucursal/zona.
validacionRouter.get('/reportes/compras-categoria-contribuyente', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta } = req.query;
    const data = await getComprasPorCategoriaContribuyente({ fechaDesde, fechaHasta, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/compras-categoria-contribuyente', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Libro IVA Digital (ARCA, R.G. 4597) - resumen Neto/Impuestos/Total de ventas y compras
// Bloqueado para usuarios restringidos: es el libro de IVA de toda la empresa (se
// presenta a nivel CUIT, no por sucursal), no tiene sentido acotarlo.
validacionRouter.get('/reportes/libro-iva-digital/resumen', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta } = req.query;
    const data = await getLibroIvaDigitalResumen({ fechaDesde, fechaHasta, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/libro-iva-digital/resumen', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Libro IVA Digital (ARCA, R.G. 4597) - genera los 4 .txt (ventas/compras x cbte/alicuotas)
// Bloqueado para usuarios restringidos, mismo motivo que el resumen de arriba.
validacionRouter.get('/reportes/libro-iva-digital/export', bloquearSiRestringido, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta } = req.query;
    const data = await getLibroIvaDigitalExport({ fechaDesde, fechaHasta, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/libro-iva-digital/export', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Cobranzas por sucursal (solo sist2): recibos (GL20000, CRJ/RMJ) agrupados
// por sucursal, resuelta vía la factura aplicada o, si no hay, la ficha del cliente.
// Bloqueado para Ecosistemas Patagónicos: no tiene sist2.
validacionRouter.get('/reportes/sist2/cobranzas', soloEcobahia, async (req, res) => {
  try {
    const { fechaDesde, fechaHasta } = req.query;
    const data = await getCobranzasSist2({ fechaDesde, fechaHasta, sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/sist2/cobranzas', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Búsqueda de clientes (sist2) para el selector de Cuenta Corriente
// Bloqueado para Ecosistemas Patagónicos: no tiene sist2.
validacionRouter.get('/reportes/sist2/clientes', soloEcobahia, async (req, res) => {
  try {
    const { q } = req.query;
    const data = await getClientesSist2({ q });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/sist2/clientes', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Cuenta corriente de cliente (solo sist2): historial completo (RM20101) con
// saldo inicial arrastrado + movimientos del período con saldo corrido.
// Bloqueado para Ecosistemas Patagónicos: no tiene sist2.
validacionRouter.get('/reportes/sist2/cuenta-corriente', soloEcobahia, async (req, res) => {
  try {
    const { cliente, fechaDesde, fechaHasta, sucursal, pendientes } = req.query;
    const data = await getCuentaCorrienteSist2({ cliente, fechaDesde, fechaHasta, sucursal, pendientes, sucursalRestringida: req.sucursalRestringida });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/sist2/cuenta-corriente', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Búsqueda de clientes (los 4 emprendimientos) para el selector de Cuenta Corriente de
// Cliente (menú "Ventas").
validacionRouter.get('/reportes/clientes', async (req, res) => {
  try {
    const { q } = req.query;
    const data = await getClientesVentas({ q, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/clientes', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Cuenta corriente de cliente (los 4 emprendimientos): historial completo
// (RM20101) con saldo inicial arrastrado + movimientos del período con saldo corrido.
// Soporta filtro de sucursal (PHONE3, ver getCuentaCorrienteCliente.js) - no se bloquea
// para usuarios restringidos, se les fuerza su sucursal igual que el resto de los
// reportes de Ventas.
validacionRouter.get('/reportes/cuenta-corriente-cliente', async (req, res) => {
  try {
    const { cliente, fechaDesde, fechaHasta, sucursal, pendientes } = req.query;
    const data = await getCuentaCorrienteCliente({
      cliente, fechaDesde, fechaHasta, sucursal, pendientes, empresa: resolverEmpresa(req), sucursalRestringida: req.sucursalRestringida,
    });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/cuenta-corriente-cliente', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Búsqueda de proveedores (los 4 emprendimientos) para el selector de Cuenta Corriente de
// Proveedor (menú "Compras").
validacionRouter.get('/reportes/proveedores', async (req, res) => {
  try {
    const { q } = req.query;
    const data = await getProveedoresCompras({ q, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/proveedores', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Reporte - Cuenta corriente de proveedor (los 4 emprendimientos): historial completo
// (PM20000 + PM30200 unidos) con saldo inicial arrastrado + movimientos del período con
// saldo corrido. Sin filtro de sucursal: a diferencia de Ventas, un comprobante de compra
// no tiene una sucursal confiable asociada (no hay equivalente a PHONE3 para proveedores),
// así que no existe forma de saber qué parte de la cuenta corriente de un proveedor le
// corresponde a cada sucursal - se habilita completo para todos los usuarios, restringidos
// o no, en vez de bloquearlo (decisión del usuario: "es imposible saber de que sucursal
// es cada proveedor").
validacionRouter.get('/reportes/cuenta-corriente-proveedor', async (req, res) => {
  try {
    const { proveedor, fechaDesde, fechaHasta, pendientes } = req.query;
    const data = await getCuentaCorrienteProveedor({ proveedor, fechaDesde, fechaHasta, pendientes, empresa: resolverEmpresa(req) });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en /reportes/cuenta-corriente-proveedor', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Overrides de clasificación (Postgres, app propia): corrección manual por comprobante
// de Sucursal/Provincia/Zona cuando el dato de GP viene en blanco o mal cargado. Se
// aplican dentro de los controllers de "por sucursal"/"por provincia" antes de agrupar.
// `empresa` viene del cliente (ver client/context/SesionContext.js) - no del servidor,
// para no tener que resolver acá los distintos "tipo" que cada pantalla usa.
validacionRouter.put('/overrides/clasificacion', async (req, res) => {
  try {
    const { empresa, tipo, comprobante, valor, valorOriginal, usuario } = req.body;
    const data = await putOverrideClasificacion({ empresa, tipo, comprobante, valor, valorOriginal, usuario });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en PUT /overrides/clasificacion', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

validacionRouter.delete('/overrides/clasificacion', async (req, res) => {
  try {
    const { empresa, tipo, comprobante } = req.body;
    const eliminado = await deleteOverrideClasificacion({ empresa, tipo, comprobante });
    res.status(200).json({ eliminado });
  } catch (e) {
    console.log('error en DELETE /overrides/clasificacion', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Bancos Cobranzas > Movimientos: sube un excel de movimientos de un banco (formato
// propio por banco), busca el cliente de GP para cada fila (RM00101, por CUIT o nombre -
// ver services/clientesGp.js) y lo persiste (Postgres propio, ver
// services/movimientosBanco.js) para poder consultarlo después por rango de fechas sin
// tener que volver a subir el excel. Bloqueado para Ecosistemas Patagónicos: por ahora
// solo busca contra el RM00101 de Ecobahia, no tiene sentido mostrarlo a otra compañía.
validacionRouter.post('/bancos-cobranzas/:banco/movimientos', soloEcobahia, async (req, res) => {
  try {
    const { banco } = req.params;
    const { filas } = req.body;
    const data = await subirMovimientos({ banco, filas });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en POST /bancos-cobranzas/:banco/movimientos', e.message);
    if (e.tipo === 'CONFLICTO_FILAS') {
      res.status(409).json({ state: 'error', message: e.message, conflictos: e.conflictos });
      return;
    }
    if (e.tipo === 'FORMATO_INVALIDO') {
      res.status(422).json({ state: 'error', message: e.message, errores: e.errores });
      return;
    }
    res.status(500).json({ state: 'error', message: e.message });
  }
});

validacionRouter.get('/bancos-cobranzas/:banco/movimientos', soloEcobahia, async (req, res) => {
  try {
    const { banco } = req.params;
    const { desde, hasta, busqueda, soloFaltantes, filtroRecibo, sucursal } = req.query;
    const data = await listarMovimientos({ banco, desde, hasta, busqueda, soloFaltantes, filtroRecibo, sucursal });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en GET /bancos-cobranzas/:banco/movimientos', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

validacionRouter.put('/bancos-cobranzas/movimientos/:id/numero-cliente', soloEcobahia, async (req, res) => {
  try {
    const { id } = req.params;
    const { custnmbrManual } = req.body;
    const data = await actualizarNumeroManual({ id, custnmbrManual, usuario: req.usuario?.usuario });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en PUT /bancos-cobranzas/movimientos/:id/numero-cliente', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Marca, por movimiento, si ya se le creo el recibo en GP - el usuario lo carga a mano
// linea por linea (ver services/movimientosBanco.js).
validacionRouter.put('/bancos-cobranzas/movimientos/:id/recibo', soloEcobahia, async (req, res) => {
  try {
    const { id } = req.params;
    const { reciboCreado } = req.body;
    const data = await actualizarReciboCreado({ id, reciboCreado, usuario: req.usuario?.usuario });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en PUT /bancos-cobranzas/movimientos/:id/recibo', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

// Retenciones por movimiento (Ganancias/IIBB/IIBB CABA/IVA/SUSS/Otra + factura a aplicar):
// dato propio de cada sucursal, no viene de GP. Si retencion='no' el servicio fuerza los
// 6 montos a null (ver services/movimientosBanco.js).
validacionRouter.put('/bancos-cobranzas/movimientos/:id/retencion', soloEcobahia, async (req, res) => {
  try {
    const { id } = req.params;
    const { retencion, facturaAplicar, montos } = req.body;
    const data = await actualizarRetencion({ id, retencion, facturaAplicar, montos, usuario: req.usuario?.usuario });
    res.status(200).json(data);
  } catch (e) {
    console.log('error en PUT /bancos-cobranzas/movimientos/:id/retencion', e.message);
    res.status(500).json({ state: 'error', message: e.message });
  }
});

module.exports = validacionRouter;
