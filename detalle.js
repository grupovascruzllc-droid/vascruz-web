// Cotización detallada: mismo orden y textos que la hoja "Cotizador" del Excel de Vascruz.
// d = desglose del vehículo (de la hoja "Cálculo de Costos"), precio = precio puesto en Santa Cruz (redondeado como en el Excel).

const e = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const usd2 = (n) => "USD " + Number(n || 0).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Transporte elegible para camiones: "cont" (contenedor) o "roro". Recalcula el desglose y el precio con las mismas
// fórmulas de la hoja "Cálculo de Costos" del Excel (P = parámetros de la web; P.roro = costos de la hoja "Cotizador RoRo").
// Devuelve null si ese transporte no es posible (no entra en contenedor, o faltan los m³ o los costos RoRo).
export function detalleModo(d, modo, P) {
  if (!d || !P) return null;
  const R = P.roro, roro = modo === "roro";
  if (roro ? !(R && d.m3 > 0) : !(d.cont > 0)) return null;
  const num = (x) => Number(x) || 0, r2 = (x) => Math.round(x * 100) / 100;
  const fob = num(d.fob), seguro = num(d.seguro), gestion = num(d.gestion), tec = d.tec;
  const flete = roro ? d.m3 * R.tarifaM3 : P.fleteCont / d.cont;
  // Contenedor cerrado directo a Bolivia: el transporte del contenedor se divide entre los camiones (reemplaza a la cigüeña).
  const directo = !roro && d.directo && P.cigDirecto > 0;
  // Camión que se baja en Iquique (desconsolidado del contenedor): trámite y transporte por camión (Parámetros C71 y C72).
  const camion = !roro && !directo && d.cat === "Camión" && P.tramCamion > 0;
  const cig = roro ? R.cig : directo ? P.cigDirecto / d.cont : camion ? P.cigCamion : P.cig;
  const agente = roro ? 0 : P.agente, puerto = roro ? 0 : P.puerto, almIqq = roro ? 0 : P.almIqq;
  const descons = roro ? R.tramite : directo ? 0 : camion ? P.tramCamion : P.tramite / d.cont;
  const ibmetro = tec === "PHEV" ? P.ibmetro : 0;
  const pagoExt = roro ? 0 : (fob + flete + seguro + agente + puerto + almIqq + descons + ibmetro + cig + gestion) * P.pagoExt;
  const despachante = roro ? R.otros : P.despachante, almAduana = roro ? 0 : P.almAduana;
  const base = fob + (flete + cig) * P.pctTransp + seguro;
  const gaR = typeof d.gaR === "number" ? d.gaR : tec === "PHEV" ? P.gaPHEV : tec === "Gasolina" ? P.gaGas : P.gaBEV;
  const iceR = typeof d.iceR === "number" ? d.iceR : tec === "PHEV" ? P.icePHEV : tec === "Gasolina" ? P.iceGas : P.iceBEV;
  const ga = base * gaR, ice = (base + ga) * iceR, iva = (base + ga + ice) * P.iva, tributos = ga + ice + iva;
  const costo = fob + flete + seguro + tributos + agente + puerto + almIqq + descons + ibmetro + pagoExt + cig + despachante + almAduana;
  const red = P.redondeo || 10;
  const precio = Math.ceil(Math.round((costo + gestion) / red * 1e6) / 1e6) * red;
  return { ...d, roro, modo: roro ? "roro" : "cont", flete: r2(flete), agente, puerto, almIqq, descons: r2(descons), ibmetro,
    directo, camion, cig: r2(cig), pagoExt: r2(pagoExt), despachante, almAduana, base: r2(base), gaR, iceR, ga: r2(ga), ice: r2(ice), iva: r2(iva), tributos: r2(tributos), precio };
}

export function filasDetalle(d) {
  const phev = d.tec === "PHEV";
  const pct = (x) => String(Math.round(x * 10000) / 100).replace(".", ",") + "%";
  // Camión en RoRo: mismos montos que la hoja "Cotizador RoRo" del Excel (flete por m³, sin gastos de contenedor).
  if (d.roro) return filasRoro(d, pct);
  // Camión bajado en Iquique (no directo): sus líneas se llaman distinto aunque el precio venga directo del Excel.
  const camion = d.camion ?? (d.cat === "Camión" && !d.directo);
  const gastos = [
    ["Compra del vehículo en China (precio FOB)", "Origen China", d.fob],
    ["Agente de carga China / inspección", "Origen China", d.agente],
    ["Naviera: flete marítimo", "Embarque", d.flete],
    ["Seguro internacional", "Embarque", d.seguro],
    ["Gasto puerto MSC Iquique", "Iquique", d.puerto],
    ["Almacenaje y manipuleo Iquique", "Iquique", d.almIqq],
    ...(d.directo ? [] : [[camion ? "Grúa, manipuleo y factura de reexpedición en Iquique" : "Desconsolidado y factura de reexpedición", "Iquique", d.descons]]),
    ...(phev && d.ibmetro ? [["IBMETRO y autorización previa (híbridos)", "Bolivia", d.ibmetro]] : []),
    [d.directo ? "Transporte del contenedor cerrado Iquique → Santa Cruz" : camion ? "Transporte del camión Iquique → Santa Cruz" : "Transporte Iquique → Santa Cruz (cigüeña)", "Traslado", d.cig],
    ["Gestión y servicio de importación", "Vascruz", d.gestion],
  ];
  const lineasTrib = lineasTributos(d, pct);
  const tributos = [
    ...lineasTrib,
    ["Agencia despachante", "Aduana", d.despachante],
    ["Almacenaje en aduana", "Aduana", d.almAduana],
  ];
  const subGastos = gastos.reduce((s, r) => s + (r[2] || 0), 0);
  const totGastos = subGastos + (d.pagoExt || 0);
  const subTrib = tributos.reduce((s, r) => s + (r[2] || 0), 0);
  return { gastos, tributos, subGastos, totGastos, subTrib };
}

// Camión que viene en RoRo (no entra en contenedor): flete = m³ × tarifa; logística en Iquique, transporte terrestre y
// otros gastos (agente China, almacenajes, despachante, aduana) como en la hoja "Cotizador RoRo"; sin comisión del 1%.
function filasRoro(d, pct) {
  const m3 = typeof d.m3 === "number" && d.m3 > 0 ? " (" + String(Math.round(d.m3 * 100) / 100).replace(".", ",") + " m³)" : "";
  const gastos = [
    ["Compra del vehículo en China (precio FOB)", "Origen China", d.fob],
    ["Flete marítimo RoRo por volumen" + m3, "Embarque", d.flete],
    ["Seguro internacional", "Embarque", d.seguro],
    ["Grúa, manipuleo y factura de reexpedición en Iquique", "Iquique", d.descons],
    ["Transporte terrestre Iquique → Santa Cruz", "Traslado", d.cig],
    ["Otros gastos (agente China, almacenajes, despachante y aduana)", "Varios", d.despachante],
    // Híbridos enchufables: el precio del Excel (hoja "Cálculo de Costos") incluye IBMETRO también en RoRo.
    ...(d.tec === "PHEV" && d.ibmetro ? [["IBMETRO y autorización previa (híbridos)", "Bolivia", d.ibmetro]] : []),
    ["Gestión y servicio de importación", "Vascruz", d.gestion],
  ];
  const tributos = lineasTributos(d, pct);
  const subGastos = gastos.reduce((s, r) => s + (r[2] || 0), 0);
  const subTrib = tributos.reduce((s, r) => s + (r[2] || 0), 0);
  return { gastos, tributos, subGastos, totGastos: subGastos, subTrib, roro: true };
}

function lineasTributos(d, pct) {
  // Cada tributo en su línea, solo los que se pagan; la suma es exactamente el total de tributos del Excel.
  // Montos separados del Excel (desde dic-2026); si la cotización es anterior y solo trae el total y las tasas,
  // se separa con la fórmula de la aduana: total = CIF × ((1+GA)(1+ICE)(1+IVA) − 1).
  const IVA = 0.1494, r2 = (x) => Math.round(x * 100) / 100;
  let t = null;
  if (typeof d.iva === "number" && typeof d.ice === "number" && typeof d.ga === "number") {
    const b = d.base || 0;
    // Montos a centavos y el IVA cierra la suma: las líneas siempre suman exactamente el total de tributos.
    const ga = r2(d.ga), ice = r2(d.ice);
    t = { ga, ice, iva: r2(r2(typeof d.tributos === "number" ? d.tributos : d.ga + d.ice + d.iva) - ga - ice),
      tGA: typeof d.gaR === "number" ? d.gaR : b ? d.ga / b : 0,
      tICE: typeof d.iceR === "number" ? d.iceR : b + d.ga ? d.ice / (b + d.ga) : 0 };
  } else if (typeof d.gaR === "number" && typeof d.iceR === "number" && d.tributos > 0) {
    const b = d.tributos / ((1 + d.gaR) * (1 + d.iceR) * (1 + IVA) - 1);
    const ga = r2(b * d.gaR), ice = r2((b + b * d.gaR) * d.iceR);
    t = { ga, ice, iva: r2(d.tributos - ga - ice), tGA: d.gaR, tICE: d.iceR };
  }
  return t ? [
    ...(t.ga > 0 ? [["Gravamen arancelario " + pct(t.tGA) + " (sobre el valor CIF)", "Aduana", t.ga]] : []),
    ...(t.ice > 0 ? [["ICE " + pct(t.tICE) + " (sobre CIF + arancel)", "Aduana", t.ice]] : []),
    ["IVA importación 14,94%" + (t.ga > 0 || t.ice > 0 ? " (sobre CIF + arancel" + (t.ice > 0 ? " + ICE)" : ")") : " (sin arancel ni ICE)"), "Aduana", t.iva],
  ] : [["Tributos aduaneros (arancel, ICE e IVA según corresponda)", "Aduana", d.tributos]];
}

// Tabla HTML del detallado. pagos = [reserva, chasis, iquique]
export function tablaDetalle(d, precio, pagos) {
  const f = filasDetalle(d);
  const fila = (n, txt, etapa, monto) => `<tr><td class="n">${n}</td><td>${e(txt)}</td><td class="et">${e(etapa)}</td><td class="m">${usd2(monto)}</td></tr>`;
  const tot = (txt, monto, fuerte) => `<tr class="${fuerte ? "tot" : "sub"}"><td></td><td colspan="2">${e(txt)}</td><td class="m">${fuerte ? usd2(monto) : usd2(monto)}</td></tr>`;
  const pg = pagos || [];
  return `<table class="det">
    <thead><tr><th class="n">N°</th><th>Gastos de importación — en orden de pago</th><th class="et">Etapa</th><th class="m">Monto USD</th></tr></thead>
    <tbody>
      ${f.gastos.map((r, i) => fila(i + 1, r[0], r[1], r[2])).join("")}
      ${tot("Subtotal gastos de importación", f.subGastos)}
      ${f.roro ? "" : `<tr><td></td><td>Comisión por pago al extranjero (1% sobre el subtotal)</td><td class="et">Pago exterior</td><td class="m">${usd2(d.pagoExt)}</td></tr>
      ${tot("Total gastos de importación", f.totGastos, true)}`}
    </tbody>
    <thead><tr><th class="n">N°</th><th>${f.roro ? "Tributos aduaneros — Aduana Bolivia" : "Pago de tributos y nacionalización — Aduana Bolivia"}</th><th class="et">Etapa</th><th class="m">Monto USD</th></tr></thead>
    <tbody>
      ${f.tributos.map((r, i) => fila(i + 1, r[0], r[1], r[2])).join("")}
      ${tot(f.roro ? "Subtotal tributos" : "Subtotal tributos y nacionalización", f.subTrib)}
    </tbody>
    ${d.descuento > 0 ? `<tbody>${tot("Total antes del descuento", precio + d.descuento)}
      <tr><td></td><td>Descuento especial al cliente</td><td class="et">Vascruz</td><td class="m">-${usd2(d.descuento)}</td></tr></tbody>` : ""}
    <tbody><tr class="gran"><td></td><td colspan="2">TOTAL VEHÍCULO PUESTO EN SANTA CRUZ (USD)</td><td class="m">${usd2(precio)}</td></tr></tbody>
  </table>
  <table class="det pagos">
    <thead><tr><th class="n">N°</th><th>Plan de pagos — momento del pago</th><th class="et">%</th><th class="m">Monto USD</th></tr></thead>
    <tbody>
      <tr><td class="n">1</td><td>Reserva del vehículo</td><td class="et">50%</td><td class="m">${usd2(pg[0])}</td></tr>
      <tr><td class="n">2</td><td>Chasis listo para cargar</td><td class="et">30%</td><td class="m">${usd2(pg[1])}</td></tr>
      <tr><td class="n">3</td><td>Vehículo en Iquique</td><td class="et">20%</td><td class="m">${usd2(pg[2])}</td></tr>
      <tr class="tot"><td></td><td>Total</td><td class="et">100%</td><td class="m">${usd2(precio)}</td></tr>
    </tbody>
  </table>`;
}

export const CSS_DETALLE = `
.det{width:100%;border-collapse:collapse;font-size:13px;margin-top:14px}
.det th{background:#141414;color:#fff;font:600 11px/1.3 var(--mono, monospace);letter-spacing:.06em;text-transform:uppercase;padding:8px 10px;text-align:left}
.det td{padding:7px 10px;border-bottom:1px solid #e6dfcd;vertical-align:top}
.det .n{width:34px;text-align:center}.det .et{width:120px}.det td.et{color:#5f5d58}.det .m{width:130px;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.det tr.sub td{background:#f8f5ee;font-weight:600}
.det tr.tot td{background:#f3ead3;font-weight:700}
.det tr.gran td{background:#141414;color:#fff;font-weight:700;font-size:14px;padding:10px}
.det.pagos{margin-top:16px}
@media (max-width:600px){.det{font-size:12px}.det .et{width:auto}.det td,.det th{padding:6px}}
`;
