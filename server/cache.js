// Lightweight in-memory cache with ETag & instant invalidation on CMS writes
const crypto = require('node:crypto');

function createStorefrontCache() {
  let version = 1;
  let cachedVersion = 0;
  let cachedPayload = null;
  let cachedJson = '';
  let cachedJsonEtag = '';
  let cachedBootstrapJs = '';
  let cachedBootstrapEtag = '';

  function computeEtag(content) {
    return '"' + crypto.createHash('sha256').update(content).digest('base64url').slice(0, 22) + '"';
  }

  function invalidate() {
    version += 1;
  }

  function getOrBuild(builderFn) {
    if (cachedVersion !== version || !cachedPayload) {
      cachedPayload = builderFn();
      cachedJson = JSON.stringify(cachedPayload);
      cachedJsonEtag = computeEtag(cachedJson);
      cachedBootstrapJs = `
(function(){
  if (!window.TL_DATA) window.TL_DATA = {};
  var live = ${cachedJson};
  if (live.products && live.products.length) window.TL_DATA.products = live.products;
  if (live.travelBlogs && live.travelBlogs.length) window.TL_DATA.travelBlogs = live.travelBlogs;
  if (live.news && live.news.length) window.TL_DATA.news = live.news;
  if (live.galleryItems && live.galleryItems.length) window.TL_DATA.galleryItems = live.galleryItems;
  window.TL_DATA.taxonomies = live.taxonomies;
  window.TL_DATA.landingPages = live.landingPages;
  window.ULIFE_CMS_LIVE = true;
})();`.trim();
      cachedBootstrapEtag = computeEtag(cachedBootstrapJs);
      cachedVersion = version;
    }
    return {
      payload: cachedPayload,
      json: cachedJson,
      jsonEtag: cachedJsonEtag,
      bootstrapJs: cachedBootstrapJs,
      bootstrapEtag: cachedBootstrapEtag,
      version: cachedVersion
    };
  }

  return { invalidate, getOrBuild };
}

module.exports = { createStorefrontCache };
