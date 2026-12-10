import { useState } from "react";
import { exportToExcelMultiHoja } from "@/functions/exportToExcel";
import DocumentosClasificacionModal from "@/components/DocumentosClasificacionModal";
import { apiFetch } from "@/functions/apiFetch";
import { useSesion } from "@/context/SesionContext";

function formatMonto(n) {
  return (n ?? 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatEntero(n) {
  return (n ?? 0).toLocaleString("es-AR");
}

function TablaCont({ titulo, grupo, onSeleccionarCont }) {
  return (
    <div className="border border-[var(--color-border)] rounded-lg overflow-hidden mb-6">
      <div className="px-4 py-3 border-b border-[var(--color-border)] bg-gray-50">
        <h2 className="font-semibold">{titulo}</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-gray-50">
              <th className="px-4 py-2 text-left font-medium text-gray-600 border-b border-[var(--color-border)]">Cont</th>
              <th className="px-4 py-2 text-left font-medium text-gray-600 border-b border-[var(--color-border)]">Cliente</th>
              <th className="px-4 py-2 text-right font-medium text-gray-600 border-b border-[var(--color-border)]">Comprobantes</th>
              <th className="px-4 py-2 text-right font-medium text-gray-600 border-b border-[var(--color-border)]">Neto</th>
              <th className="px-4 py-2 text-right font-medium text-gray-600 border-b border-[var(--color-border)]">Impuestos</th>
              <th className="px-4 py-2 text-right font-medium text-gray-600 border-b border-[var(--color-border)]">Total</th>
            </tr>
          </thead>
          <tbody>
            {grupo.rows.map((row, i) => (
              <tr
                key={row.Cont}
                onClick={() => onSeleccionarCont(row.Cont)}
                className={`cursor-pointer hover:bg-blue-50 ${i % 2 ? "" : "bg-gray-50/60"}`}
              >
                <td className="px-4 py-2 border-b border-[var(--color-border)] text-blue-700 underline">{row.Cont}</td>
                <td className="px-4 py-2 border-b border-[var(--color-border)]">{row.NombreCliente}</td>
                <td className="px-4 py-2 text-right border-b border-[var(--color-border)] tabular-nums">{formatEntero(row.CantidadComprobantes)}</td>
                <td className="px-4 py-2 text-right border-b border-[var(--color-border)] tabular-nums">{formatMonto(row.Neto)}</td>
                <td className="px-4 py-2 text-right border-b border-[var(--color-border)] tabular-nums">{formatMonto(row.Impuestos)}</td>
                <td className="px-4 py-2 text-right border-b border-[var(--color-border)] tabular-nums">{formatMonto(row.Total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-gray-100 font-semibold">
              <td colSpan={2} className="px-4 py-2 border-t-2 border-[var(--color-border)]">Total</td>
              <td className="px-4 py-2 text-right border-t-2 border-[var(--color-border)] tabular-nums">{formatEntero(grupo.totalComprobantes)}</td>
              <td className="px-4 py-2 text-right border-t-2 border-[var(--color-border)] tabular-nums">{formatMonto(grupo.totalNeto)}</td>
              <td className="px-4 py-2 text-right border-t-2 border-[var(--color-border)] tabular-nums">{formatMonto(grupo.totalImpuestos)}</td>
              <td className="px-4 py-2 text-right border-t-2 border-[var(--color-border)] tabular-nums">{formatMonto(grupo.totalGeneral)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export default function VentasPorCont() {
  const sesion = useSesion();
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [soloConP, setSoloConP] = useState(true);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [contSeleccionado, setContSeleccionado] = useState(null);

  const ejecutarBusqueda = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("fechaDesde", fechaDesde);
      params.set("fechaHasta", fechaHasta);
      params.set("soloConP", soloConP);

      const res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/reportes/ventas-por-cont?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Error al consultar");
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const buscar = (e) => {
    e.preventDefault();
    ejecutarBusqueda();
  };

  const baseCombinada = data ? [...data.zona.base, ...data.demas.base] : [];

  return (
    <div>
      <h1 className="text-xl font-semibold mb-4">Ventas por Cont (Punta Alta y zona)</h1>

      <form onSubmit={buscar} className="flex flex-wrap gap-3 items-end mb-6">
        <div>
          <label className="block text-sm mb-1">Fecha desde</label>
          <input required type="date" value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} className="border border-[var(--color-border)] rounded px-2 py-1" />
        </div>
        <div>
          <label className="block text-sm mb-1">Fecha hasta</label>
          <input required type="date" value={fechaHasta} onChange={(e) => setFechaHasta(e.target.value)} className="border border-[var(--color-border)] rounded px-2 py-1" />
        </div>
        <label className="flex items-center gap-2 text-sm pb-1.5">
          <input type="checkbox" checked={soloConP} onChange={(e) => setSoloConP(e.target.checked)} />
          Solo comprobantes fiscales (SOPNUMBE con &quot;P&quot;: FVPA, FVPB, NCPA...)
        </label>
        <button type="submit" disabled={loading} className="bg-[var(--color-primary)] text-white rounded px-4 py-1.5">
          {loading ? "Buscando..." : "Buscar"}
        </button>
      </form>

      {error && <p className="text-red-600 mb-4">{error}</p>}

      {data && data.truncated && (
        <p className="text-red-600 mb-4 font-semibold">
          ⚠ Hay {data.totalCount} comprobantes y solo se usaron los primeros 100000 para calcular. Acotá el rango antes de sumar totales.
        </p>
      )}

      {data && (
        <>
          <div className="flex justify-end mb-4">
            <button
              onClick={() => exportToExcelMultiHoja(
                [
                  { name: "Base Punta Alta y zona", rows: data.zona.base, columns: data.baseColumns },
                  { name: "Resultado Punta Alta y zona", rows: data.zona.rows, columns: data.columns },
                  { name: "Base demas", rows: data.demas.base, columns: data.baseColumns },
                  { name: "Resultado demas", rows: data.demas.rows, columns: data.columns },
                ],
                "ventas-por-cont"
              )}
              className="text-xs bg-green-700 text-white rounded px-3 py-1"
            >
              Descargar Excel
            </button>
          </div>

          <TablaCont titulo="Punta Alta y zona" grupo={data.zona} onSeleccionarCont={setContSeleccionado} />
          <TablaCont titulo="Demás localidades" grupo={data.demas} onSeleccionarCont={setContSeleccionado} />

          <div className="border border-[var(--color-border)] rounded-lg overflow-hidden mb-6">
            <div className="px-4 py-3 border-b border-[var(--color-border)] bg-gray-50">
              <h2 className="font-semibold">Total combinado (debe coincidir con IVA Ventas)</h2>
            </div>
            <table className="min-w-full text-sm">
              <tbody>
                <tr>
                  <td className="px-4 py-2 border-b border-[var(--color-border)]">Comprobantes</td>
                  <td className="px-4 py-2 text-right border-b border-[var(--color-border)] tabular-nums">{formatEntero(data.totalComprobantesTotal)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 border-b border-[var(--color-border)]">Neto</td>
                  <td className="px-4 py-2 text-right border-b border-[var(--color-border)] tabular-nums">{formatMonto(data.totalNetoTotal)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 border-b border-[var(--color-border)]">Impuestos</td>
                  <td className="px-4 py-2 text-right border-b border-[var(--color-border)] tabular-nums">{formatMonto(data.totalImpuestosTotal)}</td>
                </tr>
                <tr className="bg-gray-100 font-semibold">
                  <td className="px-4 py-2">Total general</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatMonto(data.totalGeneralTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}

      {contSeleccionado && data && (
        <DocumentosClasificacionModal
          empresa={sesion?.emprendimiento || "ecobahia"}
          tipo="cont"
          campo="Cont"
          campoLabel="Cont"
          valorGrupo={contSeleccionado}
          documentos={baseCombinada.filter((row) => row.Cont === contSeleccionado)}
          sugerencias={[...data.zona.rows, ...data.demas.rows].map((r) => r.Cont).filter((v) => v !== "En Blanco")}
          onClose={() => setContSeleccionado(null)}
          onGuardado={ejecutarBusqueda}
        />
      )}
    </div>
  );
}
