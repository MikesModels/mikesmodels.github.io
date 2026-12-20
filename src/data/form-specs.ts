// The site's three forms, field by field. This one file is shared by the site (src/pages/lab.ts, which
// reads each field from the form on the page by its name) and the forms server (worker/src/index.ts, which
// checks the required fields and lays out the email in this order, with these labels). So when a form changes:
// change its fields in index.html, list them here, and redeploy the forms server; everything else follows.
//
// No imports here: the forms server bundles this file too.

export type FormType = 'spec' | 'guided' | 'review';
export type FieldSpec = {
  name: string;   // the form control's name attribute
  label: string;  // shown in Mike's email
  required?: boolean;
  email?: boolean; // checked as an email address
  files?: boolean; // file uploads: the value is the list of file names; the files are attached
};
export type FormDef = {
  title: string;                                   // email heading
  fields: FieldSpec[];
  subject: (get: (name: string) => string) => string;
  files: boolean;                                  // whether attachments are accepted
  project?: boolean;                               // a project request: refused while commissions are closed
  summary: (get: (name: string) => string) => string; // one line for the HQ inbox
};

export const FORMS: Record<FormType, FormDef> = {
  // "Get started now": the blueprint spec sheet.
  spec: {
    title: 'New custom project: Get started now',
    files: true,
    project: true,
    summary: get => [get('title'), get('notes')].filter(Boolean).join(': '),
    subject: get => `New project (Get started now): ${get('title')} — ${get('name')}`,
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'email', label: 'Email', required: true, email: true },
      { name: 'title', label: 'Project title', required: true },
      { name: 'files', label: 'Files', files: true },
      { name: 'dims', label: 'Dimensions' },
      { name: 'qty', label: 'Quantity' },
      { name: 'date', label: 'Needed by' },
      { name: 'mat', label: 'Material' },
      { name: 'out', label: 'What do you need back?' },
      { name: 'tol', label: 'Fit-critical?' },
      { name: 'notes', label: 'Notes' },
    ],
  },
  // "Help me build it": the five-step sketchbook.
  guided: {
    title: 'New custom project: Help me build it',
    files: true,
    project: true,
    summary: get => `${get('kind')}: ${get('idea')}`,
    subject: get => `New project (Help me build it): ${get('kind')} — ${get('name')}`,
    fields: [
      { name: 'kind', label: 'What kind of thing is it?', required: true },
      { name: 'idea', label: 'The problem or idea', required: true },
      { name: 'photos', label: 'Photos', files: true },
      { name: 'size', label: 'How big is it?', required: true },
      { name: 'sketch', label: 'Sketch', files: true },
      { name: 'name', label: 'Name', required: true },
      { name: 'email', label: 'Email', required: true, email: true },
      { name: 'budget', label: 'Budget' },
    ],
  },
  // "Leave a review". Published only after Mike approves it from the email.
  review: {
    title: 'New review to approve',
    files: false,
    summary: get => `${get('rating')}/5, ${get('cat')}: ${get('text')}`,
    subject: get => `New review: ${'★'.repeat(Math.max(0, Math.min(5, parseInt(get('rating'), 10) || 0)))} ${get('cat')} — ${get('name')}`,
    fields: [
      { name: 'rating', label: 'Rating', required: true },
      { name: 'name', label: 'Name', required: true },
      { name: 'cat', label: 'Item bought', required: true },
      { name: 'text', label: 'Review', required: true },
    ],
  },
};

/** A published review, as stored in src/data/reviews.json (the forms server adds approved ones there). */
export type Review = { id: string; name: string; cat: string; rating: number; text: string; date: string };
