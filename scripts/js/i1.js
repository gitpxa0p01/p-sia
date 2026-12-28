export default async ({ page, context }) => {
  if (context.headers && Object.keys(context.headers).length > 0) {
    await page.setExtraHTTPHeaders(context.headers);
  }

  const response = await page.goto(context.url, { waitUntil: "load" });

  switch (context.return) {
    case "json":
      {
        const _ = await response.json();
        return _;
      }

      break;

    default:
      {
        const data = await response.text();
        return data;
      }
      break;
  }
};
