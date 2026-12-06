// jsdom does not implement scrollIntoView; components call it to keep the active row visible.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
