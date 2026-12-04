// ---------- Cotizar vehículo de EE.UU. (panel: administrador, asesores y socios) ----------
// Mismo cálculo que la hoja "Cotizador EE.UU." del Excel, por unidad:
//  costo hasta la aduana = (compra + factura % + grúa + A.P. + logística + naviero + desconsolidación + cigüeña + reparación) + comisión por pago al exterior 1% de todo eso
//  valor en aduana = el mayor entre la compra y precio de la Aduana × factor de depreciación (según antigüedad)
//  CIF = valor en aduana + % del transporte (naviero + cigüeña); arancel, ICE e IVA en cascada; + margen de error de aduana
//  precio = costo hasta la aduana + pago en aduana + despachante + almacenaje + gestión Vascruz + asesor − descuento (redondeado)
// Los datos salen del Excel ("Actualizar web" o "Actualizar precios") en privado/asesores → eeuu.

const vacio = (v) => v === "" || v === null || v === undefined || !isFinite(Number(v));
const num = (v) => (vacio(v) ? 0 : Number(v));
const r2 = (x) => Math.round(x * 100) / 100;
// Las ofertas de subasta duran 48 horas desde que se cargan en el Excel (columna AJ de la Base EE.UU.); después se ocultan solas.
export const VIGENCIA_H = 48;
const vence = (v) => (v && typeof v.cargado === "number" ? v.cargado + VIGENCIA_H * 36e5 : null);
const vigente = (v) => { const t = vence(v); return t === null || Date.now() < t; };

export const GASTOS_EEUU = [
  ["fac", "Factura de compra (% sobre la compra)", "%"],
  ["giro", "Comisión por pago al exterior (% sobre todos los gastos en dólares)", "%"],
  ["grua", "Grúa para recoger el vehículo en EE.UU.", "$"],
  ["ap", "A.P. (autorización previa)", "$"],
  ["log", "Logística de importación", "$"],
  ["nav", "Transporte naviero", "$"],
  ["desc", "Desconsolidación en Chile", "$"],
  ["cig", "Cigüeña (Iquique → Bolivia)", "$"],
  ["desp", "Agencia despachante", "$"],
  ["alm", "Almacenaje en aduana", "$"],
  ["marg", "Margen de error para pagos de aduana", "$"],
  ["gest", "Gestión Vascruz", "$"],
  ["ases", "Comisión del asesor", "$"],
];

export function factorDepreciacion(anio, dep, hoy = new Date()) {
  const a = parseInt(anio, 10);
  if (!a || !Array.isArray(dep)) return null;
  const f = dep[Math.min(5, Math.max(0, hoy.getFullYear() - a))];
  return typeof f === "number" ? f : null;
}

// v = { precio, anio, aduana, ga, ice }; g = gastos (los del Excel o los cambiados por el administrador); P = param general (pctTransp, iva, redondeo)
// extra = ganancia extra de Vascruz (p. ej. oferta comprada barata que se vende más cara): se suma solo al precio, sin tributos ni comisiones.
export function calcularEEUU({ v, g, P, dep, reparacion = 0, descuento = 0, extra = 0 }) {
  const faltan = [];
  const K = num(v.precio);
  if (!(K > 0)) faltan.push("precio de compra");
  const f = factorDepreciacion(v.anio, dep);
  if (f === null) faltan.push("año modelo");
  if (!(num(v.aduana) > 0)) faltan.push("precio de la Aduana");
  if (vacio(v.ga)) faltan.push("arancel");
  if (vacio(v.ice)) faltan.push("ICE");
  for (const [k, t] of GASTOS_EEUU) if (vacio(g[k])) faltan.push(t.toLowerCase());
  if (!P || !(P.iva > 0) || vacio(P.pctTransp)) faltan.push("parámetros del Excel (IVA y % de transporte)");
  if (faltan.length) return { faltan };
  const fac = K * g.fac, rep = Math.max(0, num(reparacion));
  const enDolares = K + fac + g.grua + g.ap + g.log + g.nav + g.desc + g.cig + rep, giro = enDolares * g.giro;   // giro = comisión por pago al exterior
  const hasta = enDolares + giro;
  const valor = Math.max(K, num(v.aduana) * f);
  const cif = valor + (g.nav + g.cig) * P.pctTransp;
  const ga = cif * v.ga, ice = (cif + ga) * v.ice, iva = (cif + ga + ice) * P.iva, trib = ga + ice + iva;
  const aduana = trib + g.marg;
  const costo = hasta + aduana + g.desp + g.alm;
  const desc = Math.max(0, num(descuento)), red = P.redondeo || 10, ext = Math.max(0, num(extra));
  const precio = Math.ceil(Math.round((costo + g.gest + g.ases + ext - desc) * 1e6) / 1e6 / red) * red;
  return { faltan, compra: K, factura: r2(fac), giro: r2(giro), hasta: r2(hasta), reparacion: rep, factor: f, valorAduana: r2(valor),
    cif: r2(cif), ga: r2(ga), ice: r2(ice), iva: r2(iva), tributos: r2(trib), tasaGA: v.ga, tasaICE: v.ice, tasaIVA: P.iva, margen: g.marg, pagoAduana: r2(aduana), costo: r2(costo),
    gestion: g.gest + g.ases, extra: ext, descuento: desc, precio, utilidad: r2(precio - costo - g.ases), relacion: num(v.aduana) * f > 0 ? K / (num(v.aduana) * f) : null };
}

const nombreEU = (v) => [v.marca, v.modelo, v.version].filter(Boolean).join(" ") + (v.anio ? " (" + v.anio + ")" : "");

export const HTML_EEUU = `
  <div class="secthead"><div><div class="eyebrow">Cotizaciones Vascruz</div><h1 style="margin-top:6px">Cotizar vehículo de EE.UU.</h1></div><span class="muted" id="eu-act"></span></div>
  <p class="muted" style="margin-top:0">Vehículos comprados en subastas u ofertas de Estados Unidos, por unidad. El cliente recibe el precio puesto en Santa Cruz, sin el detalle interno.</p>
  <div class="msg err" id="eu-aviso" hidden></div>
  <div class="card">
    <h2 style="margin:0 0 8px">1. Vehículo</h2>
    <label for="eu-sel">Vehículo de la Base EE.UU.</label><select id="eu-sel"></select>
    <div id="eu-otro" hidden>
      <div class="row2">
        <div><label for="eu-nombre">Vehículo</label><input id="eu-nombre" placeholder="Ej.: 2023 Ford F-150 XLT"></div>
        <div><label for="eu-anio">Año modelo</label><input id="eu-anio" type="number" min="1990" max="2100"></div>
        <div><label for="eu-estado">Nuevo o usado</label><select id="eu-estado"><option>Usado</option><option>Nuevo</option></select></div>
        <div><label for="eu-aduana">Precio de la Aduana FOB (USD)</label><input id="eu-aduana" type="number" min="0" step="any" placeholder="Buscador BCTP de la Aduana"></div>
        <div><label for="eu-ga">Arancel (%)</label><input id="eu-ga" type="number" min="0" max="100" step="any"></div>
        <div><label for="eu-ice">ICE (%)</label><input id="eu-ice" type="number" min="0" max="100" step="any"></div>
      </div>
    </div>
    <div class="row2">
      <div><label for="eu-precio">Precio de subasta u oferta (USD)</label><input id="eu-precio" type="number" min="0" step="any"></div>
      <div><label for="eu-rep">Costo de reparación (USD) <span class="muted">(se suma aparte)</span></label><input id="eu-rep" type="number" min="0" step="any" value="0"></div>
    </div>
    <div class="eu-adm" hidden style="margin-top:4px">
      <label for="eu-extra">Ganancia extra de Vascruz (USD) <span class="muted">(solo administrador: se suma al precio sin tributos; en la detallada va dentro de "Gestión y servicio")</span></label>
      <input id="eu-extra" type="number" min="0" step="any" value="0" style="max-width:220px;background:#fff8dc;color:#141414">
    </div>
    <p class="muted" id="eu-datos" style="margin:10px 0 0"></p>
  </div>
  <div class="card eu-adm" style="margin-top:18px" hidden>
    <h2 style="margin:0 0 4px">2. Gastos (solo administrador)</h2>
    <p class="muted" style="margin:0 0 10px">Valores del Excel (hoja Parámetros). Puede cambiarlos para esta cotización.</p>
    <div class="tbl"><table><thead><tr><th>Concepto</th><th class="num">Monto</th><th class="num">Valor normal</th></tr></thead><tbody id="eu-gastos"></tbody></table></div>
    <label for="eu-desc">Descuento al cliente (USD)</label><input id="eu-desc" type="number" min="0" step="any" value="0" style="max-width:200px">
  </div>
  <div class="card" style="margin-top:18px" id="eu-res"></div>
  <form class="card" id="f-eu" novalidate style="margin-top:18px">
    <h2 style="margin:0 0 8px">3. Datos del cliente</h2>
    <label for="eu-cliente">Nombre del cliente</label><input id="eu-cliente">
    <div class="row2">
      <div><label for="eu-doc">CI o NIT <span class="muted">(opcional)</span></label><input id="eu-doc"></div>
      <div><label for="eu-tel">Celular del cliente <span class="muted">(opcional)</span></label><input id="eu-tel" type="tel"></div>
    </div>
    <label for="eu-nota">Nota para el cliente <span class="muted">(opcional)</span></label><textarea id="eu-nota" rows="2"></textarea>
    <button class="btn btn-gold full" type="submit">Generar cotización</button>
    <div class="msg" id="m-eu" hidden></div>
  </form>
  <div class="space"></div>
  <div class="card" id="eu-listo" hidden></div>`;

// Desglose para la cotización detallada que ve el cliente. Se guarda YA ARMADO para el cliente, sin datos internos:
//  1) Gastos: "Valor del vehículo" (compra + ganancia extra, sin mostrarla), "Impuestos y factura de compra en EE.UU." (sin %),
//     "Gastos logísticos" = grúa + A.P. + desconsolidación + logística + margen de aduana + redondeo; reparación aparte si hay.
//  2) Transporte: naviero y cigüeña, por separado.  3) Comisión por pago al exterior (1% de los gastos en dólares, a la vista).
//  4) Pago en aduana Bolivia: arancel, ICE e IVA (solo los que se pagan), despachante y almacenaje.
//  5) Gestión y servicio de importación = gestión Vascruz + asesor (− descuento).
export function detalleEEUU(r, g) {
  const n = (v) => r2(num(v));
  const d = { vehiculo: r2(n(r.compra) + n(r.extra)), factura: n(r.factura), reparacion: n(r.reparacion), nav: n(g.nav), cig: n(g.cig),
    tasaExt: num(g.giro),
    baseAduana: n(r.cif), ga: n(r.ga), ice: n(r.ice), iva: n(r.iva), tasaGA: r.tasaGA, tasaICE: r.tasaICE, tasaIVA: r.tasaIVA,
    despachante: n(g.desp), almacenaje: n(g.alm), gestion: r2(n(g.gest) + n(g.ases) - n(r.descuento)) };
  // Todo lo que se transfiere al exterior (con su 1%) = precio − aduana − gestión; la comisión es exactamente el 1% de cada transferencia.
  const enDolares = r.precio - ["ga", "ice", "iva", "despachante", "almacenaje", "gestion"].reduce((a, k) => a + d[k], 0);
  d.pagoExt = r2(enDolares * d.tasaExt / (1 + d.tasaExt));
  d.logistica = r2(enDolares - d.pagoExt - ["vehiculo", "factura", "reparacion", "nav", "cig"].reduce((a, k) => a + d[k], 0));
  return d;
}

// Calendario de pagos del cliente (decidido por Vascruz el 4-dic-2026). Los pagos 1, 2 y 3 se transfieren al exterior y cada uno
// lleva su comisión del 1%; los pagos en Bolivia (aduana y entrega) no llevan comisión. Montos con centavos para que cuadren.
export function planEEUU(d, precio) {
  const t = d.tasaExt || 0, c2 = (x) => Math.round(x * 100) / 100;
  const ext = (n, cuando, que, base) => ({ n, cuando, que, base: c2(base), comision: c2(base * t), monto: c2(base * (1 + t)) });
  const p1 = ext("1.er pago", "Al ganar la subasta o comprar el vehículo", "Vehículo e impuestos y factura de compra (100%)", d.vehiculo + d.factura);
  const p2 = ext("2.º pago", "Antes del embarque en EE.UU.", "Gastos logísticos y transporte naviero", d.logistica + d.nav);
  const totExt = d.vehiculo + d.factura + d.logistica + d.nav + d.reparacion + d.cig + d.pagoExt;
  const m3 = c2(totExt - p1.monto - p2.monto), b3 = c2(d.reparacion + d.cig);
  const p3 = { n: "3.er pago", cuando: "Con el vehículo en Iquique, Chile", que: d.reparacion > 0 ? "Reparación y transporte a Santa Cruz" : "Transporte a Santa Cruz", base: b3, comision: c2(m3 - b3), monto: m3 };
  const m4 = c2(d.ga + d.ice + d.iva + d.despachante + d.almacenaje);
  const p4 = { n: "4.º pago", cuando: "Al llegar a la aduana en Bolivia", que: "Tributos de aduana, despachante y almacenaje", base: m4, comision: 0, monto: m4 };
  const m5 = c2(precio - p1.monto - p2.monto - p3.monto - p4.monto);
  const p5 = { n: "5.º pago", cuando: "A la entrega en Santa Cruz", que: "Gestión y servicio de importación Vascruz", base: m5, comision: 0, monto: m5 };
  return [p1, p2, p3, p4, p5];
}

export function iniciarEEUU(x) {
  const { db, doc, getDoc, addDoc, collection, serverTimestamp, $, esc, usd, telWa, busy, msg, errorEs, pagos, alCRM } = x;
  $("#p-eeuu").innerHTML = HTML_EEUU;
  const S = { datos: null, g: {} };
  const admin = () => x.ES_ADMIN();
  const OTRO = "__otro__";
  const pct = (v) => (Math.round(v * 10000) / 100).toLocaleString("es-BO") + "%";

  async function cargar() {
    await x.cargarParam();
    const PRE = x.PRECIOS();
    S.datos = PRE && PRE.eeuu;
    document.querySelectorAll("#p-eeuu .eu-adm").forEach(e => e.hidden = !admin());
    $("#eu-act").textContent = PRE && PRE.actualizado && PRE.actualizado.toDate ? "Datos al " + PRE.actualizado.toDate().toLocaleDateString("es-BO") : "";
    if (!S.datos) {
      msg($("#eu-aviso"), "Todavía no están los datos de EE.UU. en la web. El administrador debe dar \"Actualizar web\" con el Excel.", "err");
      $("#eu-res").innerHTML = ""; return;
    }
    msg($("#eu-aviso"), "", "");
    if (!Object.keys(S.g).length) S.g = { ...S.datos.param };
    const lista = (S.datos.vehiculos || []).filter(v => v.venta !== "Vendido" && vigente(v));
    const antes = $("#eu-sel").value;
    $("#eu-sel").innerHTML = `<option value="">— Elija un vehículo —</option>` +
      lista.map(v => `<option value="${esc(v.id)}">${esc(nombreEU(v))}${v.venta === "Reservado" ? " · reservado" : ""}</option>`).join("") +
      (admin() ? `<option value="${OTRO}">Otro vehículo (cotización rápida)</option>` : "");
    if (antes) $("#eu-sel").value = antes;
    pintarGastos(); elegir(false);
  }
  const actual = () => { const id = $("#eu-sel").value; return id && id !== OTRO ? (S.datos.vehiculos || []).find(v => v.id === id) : null; };
  function vehiculo() {
    const v = actual();
    if ($("#eu-sel").value === OTRO) {
      const p = (id) => ($(id).value === "" ? null : Number($(id).value) / 100);
      return { marca: $("#eu-nombre").value.trim(), anio: $("#eu-anio").value, estado: $("#eu-estado").value, aduana: $("#eu-aduana").value,
        ga: p("#eu-ga"), ice: p("#eu-ice"), precio: $("#eu-precio").value };
    }
    return v ? { ...v, precio: $("#eu-precio").value === "" ? v.precio : $("#eu-precio").value } : null;
  }
  function elegir(nuevo) {
    const v = actual();
    $("#eu-otro").hidden = $("#eu-sel").value !== OTRO;
    if (nuevo) { $("#eu-precio").value = v && v.precio ? v.precio : ""; $("#eu-rep").value = 0; $("#eu-extra").value = 0; }
    const t = vence(v);
    $("#eu-datos").textContent = v ? [v.estado, v.comb, v.carr, v.millas ? v.millas.toLocaleString("es-BO") + " millas" : "", v.colores,
      t ? "oferta vigente hasta el " + new Date(t).toLocaleString("es-BO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""].filter(Boolean).join(" · ") : "";
    calcular();
  }
  function pintarGastos() {
    if (!admin()) return;
    const N = S.datos.param;
    $("#eu-gastos").innerHTML = GASTOS_EEUU.map(([k, t, tipo]) => `<tr><td>${esc(t)}</td>
      <td class="num"><input data-g="${k}" type="number" step="any" min="0" value="${tipo === "%" ? r2(num(S.g[k]) * 100) : esc(S.g[k] ?? "")}" style="width:110px;text-align:right;background:#fff8dc;color:#141414">${tipo === "%" ? " %" : ""}</td>
      <td class="num muted">${tipo === "%" ? pct(num(N[k])) : usd(N[k])}</td></tr>`).join("");
    $("#eu-gastos").querySelectorAll("[data-g]").forEach(el => el.oninput = () => {
      const k = el.dataset.g, tipo = GASTOS_EEUU.find(g => g[0] === k)[2];
      S.g[k] = el.value === "" ? null : Number(el.value) / (tipo === "%" ? 100 : 1); calcular();
    });
  }
  function calculo() {
    const v = vehiculo(); if (!v) return null;
    return calcularEEUU({ v, g: S.g, P: x.PARAM(), dep: S.datos.param.dep, reparacion: $("#eu-rep").value, descuento: admin() ? $("#eu-desc").value : 0, extra: admin() ? $("#eu-extra").value : 0 });
  }
  function calcular() {
    const box = $("#eu-res"), r = calculo();
    if (!r) { box.innerHTML = `<p class="muted" style="margin:0">Elija un vehículo para ver el precio.</p>`; return; }
    if (r.faltan.length) { box.innerHTML = `<h2 style="margin:0 0 6px;color:#a3261b">Sin precio todavía</h2><p style="margin:0">Falta: ${r.faltan.map(esc).join("; ")}.</p>`; return; }
    const pl = planEEUU(detalleEEUU(r, S.g), r.precio), fila = (t, m, b) => `<tr><td>${b ? "<b>" : ""}${t}${b ? "</b>" : ""}</td><td class="num">${b ? "<b>" : ""}${m}${b ? "</b>" : ""}</td></tr>`;
    const interno = admin() ? `<div class="tbl" style="margin-top:12px"><table><tbody>
        ${fila("Costo hasta la aduana boliviana" + (r.reparacion ? ` (incluye reparación ${usd(r.reparacion)})` : ""), usd(r.hasta))}
        ${fila(`Valor en aduana: el mayor entre la compra y la Aduana × ${r.factor.toLocaleString("es-BO")}`, usd(r.valorAduana))}
        ${fila("Valor CIF (base de tributos)", usd(r.cif))}
        ${r.ga > 0 ? fila(`Gravamen arancelario ${pct(r.tasaGA)}`, usd(r.ga)) : ""}${r.ice > 0 ? fila(`ICE ${pct(r.tasaICE)}`, usd(r.ice)) : ""}
        ${fila(`IVA importación ${pct(r.tasaIVA)}`, usd(r.iva))}${fila("Total tributos", usd(r.tributos), true)}${fila("Margen de error de aduana", usd(r.margen))}
        ${fila("Total a pagar en aduana", usd(r.pagoAduana), true)}${fila("Despachante y almacenaje", usd(num(S.g.desp) + num(S.g.alm)))}
        ${fila("Costo puesto en Santa Cruz", usd(r.costo), true)}${fila("Gestión Vascruz + asesor", usd(r.gestion))}
        ${r.extra ? fila("Ganancia extra de Vascruz (sin tributos)", usd(r.extra)) : ""}${r.descuento ? fila("Descuento", "-" + usd(r.descuento)) : ""}
      </tbody></table></div>
      <p style="margin:10px 0 0;color:#a3261b"><b>Uso interno:</b> utilidad Vascruz ${usd(r.utilidad)}${r.relacion !== null && r.relacion < 0.7 ? " · la compra es el " + Math.round(r.relacion * 100) + "% del precio de la Aduana: los tributos se calculan sobre el precio de la Aduana" : ""}</p>` : "";
    box.innerHTML = `<div class="eyebrow">Resultado</div><h2 style="margin:4px 0 6px">Precio puesto en Santa Cruz: ${usd(r.precio)}</h2>
      <div class="tbl" style="margin-top:10px"><table><thead><tr><th>Plan de pagos</th><th>Momento</th><th class="num">Monto</th></tr></thead><tbody>
        ${pl.map(x => `<tr><td><b>${x.n}</b><br><span class="muted">${esc(x.que)}${x.comision ? " + comisión por pago al exterior (" + usd(x.comision) + ")" : ""}</span></td><td>${esc(x.cuando)}</td><td class="num"><b>${usd(x.monto)}</b></td></tr>`).join("")}</tbody></table></div>${interno}`;
  }
  $("#eu-sel").onchange = () => elegir(true);
  for (const id of ["#eu-precio", "#eu-rep", "#eu-extra", "#eu-desc", "#eu-nombre", "#eu-anio", "#eu-aduana", "#eu-ga", "#eu-ice"]) $(id).oninput = calcular;
  $("#eu-estado").onchange = calcular;

  $("#f-eu").onsubmit = (e) => { e.preventDefault(); const mm = $("#m-eu"), r = calculo(), v = vehiculo(), cliente = $("#eu-cliente").value.trim();
    if (!r) return msg(mm, "Elija un vehículo.", "err");
    if (r.faltan.length) return msg(mm, "Falta: " + r.faltan.join("; ") + ".", "err");
    if (!cliente) return msg(mm, "Escriba el nombre del cliente.", "err");
    busy(e.target.querySelector("button[type=submit]"), async () => {
      try {
        msg(mm, "", "");
        const ME = x.ME(), PERFIL = x.PERFIL(), hoy = new Date(), tel = $("#eu-tel").value.trim(), nombre = nombreEU(v);
        const numero = "VC-USA-" + hoy.toISOString().slice(2, 10).replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
        // La cotización se abre con un enlace público: solo lleva lo que ve el cliente (sin utilidad ni margen de aduana).
        // Asesores y administrador agregan el desglose para la cotización detallada (igual que en las de China).
        const conDetalle = x.ROL() === "asesor" || x.ROL() === "admin";
        const ref = await addDoc(collection(db, "proformas"), {
          tipo: "eeuu", numero, fecha: serverTimestamp(), fecha_txt: hoy.toLocaleDateString("es-BO"), validez_dias: 7,
          asesor_uid: ME.uid, asesor_nombre: (PERFIL && PERFIL.nombre) || ME.email, asesor_tel: (PERFIL && PERFIL.telefono) || "", asesor_email: ME.email, asesor_rol: x.ROL(),
          cliente_nombre: cliente, cliente_doc: $("#eu-doc").value.trim(), cliente_tel: tel, nota: $("#eu-nota").value.trim(),
          vehiculo: { marca: v.marca || "", modelo: [v.modelo, v.version].filter(Boolean).join(" "), version: "", anio: v.anio || "", estado: v.estado || "",
            millas: v.millas || null, comb: v.comb || "", carr: v.carr || "", colores: v.colores || "", foto: v.foto || "" },
          con_reparacion: r.reparacion > 0, precio: r.precio, plan: planEEUU(detalleEEUU(r, S.g), r.precio), unidades: 1,
          ...(conDetalle ? { detalle: detalleEEUU(r, S.g) } : {}),
        });
        const url = location.origin + location.pathname.replace(/acceso\.html$/, "") + "eeuu.html?id=" + ref.id;
        alCRM({ tipo: "proforma", ref: ref.id, numero, cliente_nombre: cliente, cliente_tel: tel, vehiculo: "EE.UU.: " + nombre, precio: r.precio, enlace: url });
        const texto = `Hola ${cliente}, le comparto su cotización de Vascruz Import & Export SRL: ${nombre} desde EE.UU. — ${usd(r.precio)} puesto en Santa Cruz.\n${url}`;
        const urlDet = url + "&v=detalle";
        const textoDet = `Hola ${cliente}, le comparto la cotización detallada de Vascruz Import & Export SRL: ${nombre} desde EE.UU. — ${usd(r.precio)} puesto en Santa Cruz, con el desglose de todos los gastos de importación.\n${urlDet}`;
        const bloque = (tit, sub, u, t, idc) => `<div class="card" style="padding:18px;margin-top:12px"><h3 style="margin:0">${tit}</h3><p class="muted" style="margin:4px 0 0">${sub}</p>
          <p class="muted" style="margin:6px 0 0;word-break:break-all;font-size:13px">${esc(u)}</p>
          <div class="actions"><a class="btn btn-gold" href="https://wa.me/${telWa(tel)}?text=${encodeURIComponent(t)}" target="_blank" rel="noopener">Enviar por WhatsApp</a>
          <a class="btn btn-line" href="${esc(u)}" target="_blank" rel="noopener">Ver</a>
          <a class="btn btn-line" href="${esc(u + "&imprimir=1")}" target="_blank" rel="noopener">Imprimir / PDF</a>
          <button class="btn btn-line" type="button" data-copiar="${esc(u)}">Copiar enlace</button></div></div>`;
        $("#eu-listo").hidden = false;
        $("#eu-listo").innerHTML = `<div class="eyebrow">Cotización ${esc(numero)} lista</div><h2 style="margin:6px 0">Compártala con su cliente</h2>
          ${bloque("Cotización resumida", "Precio puesto en Santa Cruz y plan de pagos.", url, texto)}
          ${conDetalle ? bloque("Cotización detallada", "Con el desglose de todos los gastos de importación y los tributos de aduana.", urlDet, textoDet) : ""}`;
        $("#eu-listo").querySelectorAll("[data-copiar]").forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.copiar).then(() => b.textContent = "Enlace copiado ✓"));
        $("#eu-listo").scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (err) { msg(mm, errorEs(err), "err"); }
    });
  };
  return { cargar };
}
