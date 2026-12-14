/**
 * French → English translations for user-facing API messages.
 * French is the reference language of the API; English is returned when the
 * request has `Accept-Language: en…` (or `?lang=en`).
 */
const EXACT: Record<string, string> = {
  'Aucun fichier reçu (champ "file")': 'No file received ("file" field)',
  'Célébration introuvable': 'Celebration not found',
  'Cette intention est déjà payée': 'This intention has already been paid',
  "Cette formule n'est plus disponible": 'This plan is no longer available',
  'Code invalide ou expiré': 'Invalid or expired code',
  'Confirmez le paiement sur votre téléphone MTN (code PIN MoMo).':
    'Confirm the payment on your MTN phone (MoMo PIN).',
  'Finalisez le paiement sur la page Orange Money.': 'Complete the payment on the Orange Money page.',
  'Événement introuvable': 'Event not found',
  'Formats acceptés : JPEG, PNG, WebP': 'Accepted formats: JPEG, PNG, WebP',
  'Formule introuvable': 'Plan not found',
  'Intention introuvable': 'Intention not found',
  'Les communiqués sont réservés aux abonnés. Abonnez-vous à votre paroisse.':
    'Announcements are reserved for subscribers. Subscribe to your parish.',
  'Mot de passe réinitialisé avec succès': 'Password reset successfully',
  'Numéro de téléphone invalide': 'Invalid phone number',
  'Paiement confirmé': 'Payment confirmed',
  'Paiement échoué': 'Payment failed',
  'Paiement introuvable': 'Payment not found',
  'Paroisse introuvable': 'Parish not found',
  'Si un compte correspond, un code de réinitialisation a été envoyé.':
    'If an account matches, a reset code has been sent.',
  'Simulation : confirmez le paiement MTN MoMo sur votre téléphone.':
    'Simulation: confirm the MTN MoMo payment on your phone.',
  'Simulation : confirmez le paiement Orange Money sur votre téléphone.':
    'Simulation: confirm the Orange Money payment on your phone.',
  'Simulation : paiement confirmé': 'Simulation: payment confirmed',
  'Simulation : paiement refusé': 'Simulation: payment declined',
  "Vous n'êtes pas abonné à cette paroisse.": 'You are not subscribed to this parish.',
  'Réinitialisation de votre mot de passe': 'Reset your password',
};

const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  [/^MTN MoMo a refusé la demande \((\d+)\)$/, (_, s) => `MTN MoMo declined the request (${s})`],
  [/^Orange Money a refusé la demande \((\d+)\)$/, (_, s) => `Orange Money declined the request (${s})`],
  [/^Lectures du (\S+) indisponibles pour le moment$/, (_, d) => `Readings for ${d} are not available right now`],
  [
    /^Paroisse Connect : votre code de réinitialisation est (\d+)\. Il expire dans (\d+) minutes\.$/,
    (_, c, m) => `Paroisse Connect: your password reset code is ${c}. It expires in ${m} minutes.`,
  ],
];

export type Lang = 'fr' | 'en';

export function langFrom(acceptLanguage?: string | string[], query?: string): Lang {
  const q = (query ?? '').toLowerCase();
  if (q.startsWith('en')) return 'en';
  if (q.startsWith('fr')) return 'fr';
  const h = (Array.isArray(acceptLanguage) ? acceptLanguage[0] : acceptLanguage ?? '').toLowerCase().trim();
  return h.startsWith('en') ? 'en' : 'fr';
}

export function translate(message: string, lang: Lang): string {
  if (lang === 'fr' || typeof message !== 'string') return message;
  if (EXACT[message]) return EXACT[message];
  for (const [re, fn] of PATTERNS) {
    const m = message.match(re);
    if (m) return fn(...m);
  }
  return message;
}

/** Translate the `message` field(s) of a response body, recursively (depth-limited). */
export function translateBody<T>(body: T, lang: Lang, depth = 0): T {
  if (lang === 'fr' || body === null || typeof body !== 'object' || depth > 3) return body;
  if (Array.isArray(body)) return body.map((b) => translateBody(b, lang, depth + 1)) as T;
  const out: any = { ...(body as any) };
  if (typeof out.message === 'string') out.message = translate(out.message, lang);
  else if (Array.isArray(out.message)) out.message = out.message.map((m: string) => translate(m, lang));
  for (const k of ['data']) if (out[k] && typeof out[k] === 'object') out[k] = translateBody(out[k], lang, depth + 1);
  return out;
}
