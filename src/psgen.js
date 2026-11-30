/* ---------- Core logic (ported 1:1 from src/index.js of the original) ---------- */

// Prefix each line with an ascending then descending run of P's: PS, PPS, PPPS, PPPS, PPS, PS
function pyramid(L) {
    let s = "";
    let j = L.length;
    const len = L.length;
    for (let i = 1; i <= len; i++) {
        const P = i <= Math.floor(len / 2) ? "P".repeat(i) : "P".repeat(j);
        s += P + "S: " + L[i - 1] + "\n";
        j--;
    }
    return s;
}

// Split L into n consecutive chunks (balanced when it doesn't divide evenly)
function chunkify(L, n, balanced) {
    if (n < 2) return [L];
    const len = L.length;
    const out = [];
    let i = 0, size;
    if (len % n === 0) {
        size = Math.floor(len / n);
        while (i < len) out.push(L.slice(i, i += size));
    } else if (balanced) {
        while (i < len) {
            size = Math.ceil((len - i) / n--);
            out.push(L.slice(i, i += size));
        }
    } else {
        n--;
        size = Math.floor(len / n);
        if (len % size === 0) size--;
        while (i < size * n) out.push(L.slice(i, i += size));
        out.push(L.slice(size * n));
    }
    return out;
}

function generate(lines, n) {
    const chunks = chunkify(lines, n, true);
    return chunks.map(pyramid).join("");   // text lines separated by "\n"
}

/* ---------- Editor -> list of HTML lines ---------- */

const BLOCKS = new Set(["P","DIV","LI","UL","OL","H1","H2","H3","H4","H5","H6","BLOCKQUOTE","PRE","TR"]);
const escapeHtml = s => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const isBlank = h => h.replace(/<[^>]*>|&nbsp;|\s|​/g, "") === "";

function getLines(root) {
    const lines = [];
    let cur = "";
    const flush = () => { if (!isBlank(cur)) lines.push(cur.trim()); cur = ""; };
    (function walk(parent) {
        for (const node of parent.childNodes) {
            if (node.nodeType === 3) { cur += escapeHtml(node.nodeValue); continue; }
            if (node.nodeType !== 1) continue;
            if (node.tagName === "BR") { flush(); continue; }
            const complex = node.querySelector("br") || [...BLOCKS].some(b => node.querySelector(b));
            if (BLOCKS.has(node.tagName)) { flush(); walk(node); flush(); }
            else if (complex) walk(node);
            else cur += node.outerHTML;
        }
    })(root);
    flush();
    return lines;
}

/* ---------- UI wiring ---------- */

const $ = id => document.getElementById(id);
const editor = $("editor"), result = $("result"), statusEl = $("status");
let resultHtml = "", resultText = "";

document.execCommand("defaultParagraphSeparator", false, "p");
try { document.execCommand("styleWithCSS", false, true); } catch (e) {}

// Toolbar buttons keep the editor selection (mousedown would steal focus)
document.querySelectorAll(".toolbar button[data-cmd]").forEach(b => {
    b.addEventListener("mousedown", e => e.preventDefault());
    b.addEventListener("click", () => { editor.focus(); document.execCommand(b.dataset.cmd); });
});
function bindSelect(id, cmd) {
    const el = $(id);
    el.addEventListener("change", () => {
        if (!el.value) return;
        editor.focus(); document.execCommand(cmd, false, el.value); el.value = "";
    });
}
bindSelect("fontName", "fontName");
bindSelect("fontSize", "fontSize");
$("foreColor").addEventListener("input", e => { editor.focus(); document.execCommand("foreColor", false, e.target.value); });
$("backColor").addEventListener("input", e => { editor.focus(); document.execCommand("hiliteColor", false, e.target.value); });

// Emoji picker
const EMOJIS = "😀 😂 🥹 😍 😎 🤔 😭 🥶 🔥 💫 ✨ ❤️ 👍 👀 🎉 🍻 ☕️ 🧊 🇬🇷 🧥 🙏 💀 🤝 🫡".split(" ");
const pop = $("emojiPop");
EMOJIS.forEach(em => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = em;
    b.addEventListener("mousedown", e => e.preventDefault());
    b.addEventListener("click", () => { editor.focus(); document.execCommand("insertText", false, em); pop.classList.remove("open"); });
    pop.appendChild(b);
});
$("emojiBtn").addEventListener("mousedown", e => e.preventDefault());
$("emojiBtn").addEventListener("click", () => pop.classList.toggle("open"));
document.addEventListener("click", e => { if (!e.target.closest(".emoji-wrap")) pop.classList.remove("open"); });

// Paste formatted text: keep only safe inline formatting, one paragraph per line
const KEEP_STYLE = ["font-weight","font-style","text-decoration","text-decoration-line","color","background-color","font-size","font-family"];
const INLINE_TAGS = { B:"b", STRONG:"b", I:"i", EM:"i", U:"u", S:"s", STRIKE:"s", DEL:"s" };
const SEP = "\u0001";

function sanitizeNode(node) {
    if (node.nodeType === 3) return escapeHtml(node.nodeValue.replace(/\s+/g, " "));
    if (node.nodeType !== 1) return "";
    const tag = node.tagName;
    if (["SCRIPT","STYLE","META","TITLE","HEAD"].includes(tag)) return "";
    if (tag === "BR") return SEP;
    let inner = "";
    for (const c of node.childNodes) inner += sanitizeNode(c);
    if (BLOCKS.has(tag) || tag === "TABLE" || tag === "TD" || tag === "TH") return SEP + inner + SEP;
    let out = inner;
    const css = [];
    for (const p of KEEP_STYLE) {
        const v = node.style && node.style.getPropertyValue(p);
        if (v && !/^(inherit|initial|normal|none)$/i.test(v)) css.push(p + ": " + v.replace(/["<>]/g, ""));
    }
    if (tag === "FONT") {
        const c = node.getAttribute("color"), f = node.getAttribute("face");
        if (c) css.push("color: " + c.replace(/["<>;]/g, ""));
        if (f) css.push("font-family: " + f.replace(/["<>;]/g, ""));
    }
    if (css.length) out = '<span style="' + css.join("; ") + '">' + out + "</span>";
    if (INLINE_TAGS[tag]) out = "<" + INLINE_TAGS[tag] + ">" + out + "</" + INLINE_TAGS[tag] + ">";
    return out;
}

function htmlToParagraphs(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return sanitizeNode(doc.body).split(SEP)
        .filter(l => !isBlank(l)).map(l => "<p>" + l.trim() + "</p>").join("");
}

editor.addEventListener("paste", e => {
    e.preventDefault();
    const cd = e.clipboardData || window.clipboardData;
    const h = cd.getData("text/html");
    let html = h ? htmlToParagraphs(h) : "";
    if (!html) {
        html = cd.getData("text/plain").replace(/\r/g, "").split("\n")
            .map(l => "<p>" + (escapeHtml(l) || "<br>") + "</p>").join("");
    }
    document.execCommand("insertHTML", false, html);
});

function say(msg) { statusEl.textContent = msg; clearTimeout(say.t); say.t = setTimeout(() => statusEl.textContent = "", 2500); }

// Generate
$("btn").addEventListener("click", () => {
    const lines = getLines(editor);
    if (!lines.length) { say("Écrivez d'abord quelques lignes !"); editor.focus(); return; }
    let n = parseInt($("nbrPyramids").value, 10);
    if (!Number.isFinite(n) || n < 1) n = 1;
    n = Math.min(n, lines.length);
    $("nbrPyramids").value = n;
    const text = generate(lines, n);
    const rows = text.split("\n").filter(Boolean);
    resultHtml = rows.join("<br>");
    const tmp = document.createElement("div"); tmp.innerHTML = resultHtml.replace(/<br>/g, "\n");
    resultText = tmp.textContent;
    result.classList.remove("placeholder");
    result.innerHTML = resultHtml;
    $("count").textContent = rows.length + " ligne" + (rows.length > 1 ? "s" : "");
    selectResult();
});

function selectResult() {
    const r = document.createRange(); r.selectNodeContents(result);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
}
result.addEventListener("click", selectResult);

// Copy rich text (HTML + plain fallback)
$("copyBtn").addEventListener("click", async () => {
    if (!resultHtml) { say("Rien à copier pour l'instant."); return; }
    try {
        await navigator.clipboard.write([new ClipboardItem({
            "text/html": new Blob([resultHtml], { type: "text/html" }),
            "text/plain": new Blob([resultText], { type: "text/plain" }),
        })]);
        say("Copié ! ✨");
    } catch (err) {
        selectResult();
        const ok = document.execCommand("copy");
        say(ok ? "Copié ! ✨" : "Sélectionné — faites Ctrl/Cmd+C");
    }
});
