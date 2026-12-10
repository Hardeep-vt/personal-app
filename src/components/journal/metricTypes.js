export const METRIC_TYPES = ['number', 'boolean', 'scale', 'text']

export const METRIC_TYPE_LABELS = {
  number: 'Number',
  boolean: 'Yes / No',
  scale: 'Scale (1–5)',
  text: 'Free text',
}

export function sortMetrics(metrics) {
  return [...metrics].sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
}
