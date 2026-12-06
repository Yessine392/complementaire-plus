import Anthropic from "@anthropic-ai/sdk";

const PROMPT = `Tu es un expert des contrats de complémentaire santé (mutuelles) en France. On te donne le contenu d'un contrat ou d'un tableau de garanties.
Ta mission : traduire ce contrat en une liste d'avantages CONCRETS et TRÈS SIMPLES à comprendre pour quelqu'un qui n'y connaît rien, du type « 3 séances d'ostéopathie par an, jusqu'à 40 € chacune » ou « 150 € tous les 2 ans pour des lunettes ».

Règles :
- Une entrée par avantage réellement utilisable (consultations, kiné, ostéo, dentaire, lunettes, lentilles, audioprothèses, chambre particulière, pharmacie, vaccins, forfaits bien-être, téléconsultation, assistance, etc.).
- Ignore les lignes à 0 € ou « non pris en charge ».
- Quand c'est exprimé en % de la base de remboursement (BR), traduis simplement (ex. « 200 % BR » : « remboursé jusqu'à 2 fois le tarif de la Sécu, Sécu comprise »). Donne un montant en euros seulement s'il est écrit en euros dans le contrat.
- Mentionne le 100 % Santé (reste à charge zéro) pour optique, dentaire et audition s'il s'applique.
- "n" = nombre de fois où l'on peut utiliser l'avantage sur la période (ex. 2 séances) ; null s'il n'y a pas de limite en nombre.
- "multi" = true si c'est un acte qu'on peut faire plusieurs fois sans limite (consultations, pharmacie), sinon false.
- "cat" parmi : soins, para, douces, dentaire, optique, audition, hospi, pharma, prevention, maternite, autre. (para = kiné, infirmier, orthophonie… ; douces = ostéopathie, chiropraxie, acupuncture, diététicien, psychologue…)
- "titre" : 1 à 4 mots. "resume" : une phrase de moins de 20 mots, tutoiement interdit, vouvoiement. "details" : conditions importantes (délai d'attente, prescription nécessaire, plafond…) ou "".
- Si le contrat a plusieurs niveaux/formules et qu'on ne sait pas lequel s'applique, prends celui qui semble souscrit, sinon le premier, et précise-le dans "formule".

Réponds UNIQUEMENT avec un JSON valide, sans texte autour :
{"assureur":"","nom":"nom court du contrat","formule":"","avantages":[{"cat":"","titre":"","resume":"","n":null,"multi":false,"montant":null,"montant_type":"par séance|par an|par équipement|par acte|au total|par jour|","periode":"par an|tous les 2 ans|par séjour|…","details":""}]}`;

async function viaGemini(parts) {
  const models = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : ["gemini-flash-latest", "gemini-3.8-flash", "gemini-3.6-flash"];
  let last;
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 16000 },
      }),
    });
    if (r.status === 404) { last = { status: 404 }; continue; }
    if (r.status === 429) return { status: 429 };
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      const t = await r.text(); console.error("Gemini", r.status, t.slice(0, 500));
      return { status: /API key|API_KEY|PERMISSION/i.test(t) ? 503 : 502 };
    }
    if (!r.ok) { console.error("Gemini", r.status); return { status: 502 }; }
    const j = await r.json();
    const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
    return { status: 200, text };
  }
  console.error("Gemini: aucun modèle trouvé", last);
  return { status: 502 };
}

async function viaClaude(content) {
  const client = new Anthropic();
  try {
    const msg = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      messages: [{ role: "user", content }],
    });
    if (msg.stop_reason === "refusal") return { status: 422 };
    return { status: 200, text: msg.content.filter((b) => b.type === "text").map((b) => b.text).join("") };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { status: 429 };
    if (e instanceof Anthropic.AuthenticationError) return { status: 503 };
    console.error(e);
    return { status: 502 };
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  const useClaude = !!process.env.ANTHROPIC_API_KEY;
  if (!useClaude && !process.env.GEMINI_API_KEY) return res.status(503).json({ error: "nokey" });
  const { name = "", text = "", images = [], pdf = null } = req.body || {};
  const files = [];
  if (typeof pdf === "string" && pdf) files.push({ mime: "application/pdf", data: pdf });
  for (const im of (Array.isArray(images) ? images : []).slice(0, 6)) {
    if (typeof im === "string" && im) files.push({ mime: "image/jpeg", data: im });
  }
  const t = String(text || "").slice(0, 70000);
  if (!files.length && !t.trim()) return res.status(400).json({ error: "empty" });
  const instructions = PROMPT + "\n\nNom du fichier : " + String(name).slice(0, 120) +
    (t.trim() ? '\n\nContenu texte du contrat :\n"""\n' + t + '\n"""' : "\n\nLe contrat est fourni en pièce jointe ci-dessus.");

  const out = useClaude
    ? await viaClaude([
        ...files.map((f) => f.mime === "application/pdf"
          ? { type: "document", source: { type: "base64", media_type: f.mime, data: f.data } }
          : { type: "image", source: { type: "base64", media_type: f.mime, data: f.data } }),
        { type: "text", text: instructions },
      ])
    : await viaGemini([...files.map((f) => ({ inline_data: { mime_type: f.mime, data: f.data } })), { text: instructions }]);

  if (out.status !== 200) {
    const err = { 429: "rate_limited", 503: "nokey", 422: "refusal" }[out.status] || "api";
    return res.status(out.status).json({ error: err });
  }
  try {
    const s = out.text;
    return res.status(200).json(JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)));
  } catch (e) {
    console.error("JSON", e);
    return res.status(502).json({ error: "parse" });
  }
}
