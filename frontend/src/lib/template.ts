/** Placeholders that can be used in email templates, with a short description each. */
export const TEMPLATE_VARIABLES = {
  university: 'University name',
  program: 'Program name',
  coordinator: 'Coordinator name (first line of the contact, without the email)',
  degree: 'Bachelor, Master, PhD…',
  deadline: 'Program deadline',
  applicationNumber: 'Your application number',
  name: 'Your name',
} as const;

export type TemplateVariable = keyof typeof TEMPLATE_VARIABLES;
export type TemplateValues = Partial<Record<TemplateVariable, string | null | undefined>>;

const PLACEHOLDER = /\{\{\s*([A-Za-z]+)\s*\}\}/g;

/**
 * Fills in {{placeholders}}. Known placeholders without a value, and unknown ones,
 * are left in place so they stand out, and are reported back.
 */
export function renderTemplate(
  text: string,
  values: TemplateValues,
): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const out = text.replace(PLACEHOLDER, (match, key: string) => {
    const value = key in TEMPLATE_VARIABLES ? values[key as TemplateVariable]?.trim() : undefined;
    if (!value) {
      missing.add(key);
      return match;
    }
    return value;
  });
  return { text: out, missing: [...missing] };
}

const EMAIL = /[^\s<>(),;:"']+@[^\s<>(),;:"']+\.[^\s<>(),;:"']+/;

/** The first email address in free text such as "Dr. Anna Schmidt <anna@tum.de>". */
export const extractEmail = (contact: string | null | undefined) =>
  contact?.match(EMAIL)?.[0] ?? null;

/** A name to address the coordinator by: the first line, without emails, phones or brackets. */
export function coordinatorName(contact: string | null | undefined): string | null {
  const firstLine = contact?.split('\n').find((l) => l.trim()) ?? '';
  const name = firstLine
    .replace(new RegExp(EMAIL, 'g'), '')
    .replace(/\+?\d[\d\s()-]{6,}/g, '')
    .replace(/[<>()[\]]/g, '')
    .replace(/[\s,;:|–-]+$/g, '')
    .replace(/^[\s,;:|–-]+/g, '')
    .trim();
  return name || null;
}

/** Copies text, falling back to execCommand where the Clipboard API is unavailable (plain HTTP). */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Copy failed. Select the text and copy it manually.');
}

export const EXAMPLE_SNIPPETS = [
  {
    title: 'Question for the coordinator',
    subject: 'Question about the {{program}} application',
    body: 'Dear {{coordinator}},\n\nI am preparing my application for the {{program}} program at {{university}} and have a question:\n\n…\n\nThank you for your time.\n\nBest regards,\n{{name}}',
  },
  {
    title: 'Application status follow-up',
    subject: 'Application {{applicationNumber}}: status inquiry',
    body: 'Dear {{coordinator}},\n\nI submitted my application for the {{program}} program at {{university}} (application number {{applicationNumber}}). Could you please confirm that it is complete and let me know when I can expect a decision?\n\nBest regards,\n{{name}}',
  },
  {
    title: 'Accept the offer',
    subject: 'Acceptance of offer: {{program}}',
    body: 'Dear {{coordinator}},\n\nThank you very much for the offer of admission to the {{program}} program at {{university}}. I am happy to accept it.\n\nCould you please let me know the next steps for enrolment and the documents I need for my visa application?\n\nBest regards,\n{{name}}',
  },
];
