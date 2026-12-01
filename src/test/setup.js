import '@testing-library/jest-dom';

if (!HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = () => {};
}

if (!URL.createObjectURL) {
  URL.createObjectURL = () => 'blob:mock-url';
}

if (!URL.revokeObjectURL) {
  URL.revokeObjectURL = () => {};
}
