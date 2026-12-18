// Only advertise the local unpacked extension ID. This script cannot read bookmarks.
if(window===window.top && /^\/launchpad\/(index\.html)?$/.test(location.pathname)){
 document.documentElement.dataset.launchpadPicker=chrome.runtime.id
}
