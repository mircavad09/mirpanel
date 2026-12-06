// Dedicated explicit entry; never switches a preview into a real session.
if(document.querySelector('meta[name="customer-view-mode"]')?.content!=='manage')throw Error('Real nümayəndəlik sessiyası yoxdur.');
await import('./customer-view.js?v=management-20261207');
