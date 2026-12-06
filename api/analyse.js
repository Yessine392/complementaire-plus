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

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: "nokey" });
  const { name = "", text = "", images = [], pdf = null } = req.body || {};
  const content = [];
  if (typeof pdf === "string" && pdf) {
    content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } });
  }
  for (const im of (Array.isArray(images) ? images : []).slice(0, 6)) {
    if (typeof im === "string" && im) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: im } });
  }
  const t = String(text || "").slice(0, 70000);
  content.push({
    type: "text",
    text: PROMPT + "\n\nNom du fichier : " + String(name).slice(0, 120) +
      (t.trim() ? '\n\nContenu texte du contrat :\n"""\n' + t + '\n"""' : "\n\nLe contrat est fourni en pièce jointe ci-dessus."),
  });
  if (content.length === 1 && !t.trim()) return res.status(400).json({ error: "empty" });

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
    if (msg.stop_reason === "refusal") return res.status(422).json({ error: "refusal" });
    const out = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const json = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
    return res.status(200).json(json);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "rate_limited" });
    if (e instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: "nokey" });
    if (e instanceof Anthropic.APIError) { console.error("API", e.status, e.message); return res.status(502).json({ error: "api" }); }
    console.error(e);
    return res.status(500).json({ error: "parse" });
  }
}
