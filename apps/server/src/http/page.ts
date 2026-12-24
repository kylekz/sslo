const PAGE_STYLE = `<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 24rem; margin: 10vh auto; padding: 0 1rem; color: #223; }
  table { width: 100%; border-collapse: collapse; }
  th { font-weight: normal; text-align: left; }
  td { text-align: right; }
  th, td { padding: .3rem 0; border-bottom: 1px solid #ccd; }
  input, button { font: inherit; width: 100%; box-sizing: border-box; padding: .6rem; margin: .4rem 0 1rem; }
</style>`;

/** One of the few web pages the server has. */
export const htmlPage = (title: string, body: string): string => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${PAGE_STYLE}
<h1>${title}</h1>
${body}
</html>`;

export const PAGE_HEADERS = {
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
  "referrer-policy": "no-referrer",
};
