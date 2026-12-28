export default async ({ page, context }) => {
  // Execute fetch within the browser context
  const data = await page.evaluate(async ({ endpoint, headers, body }) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...headers
      },
      body: JSON.stringify(body)
    });

    switch (context.return) {
      case "json":
        {
          const _ = await res.json();
          return _;
        }

        break;

      default:
        {
          const data = await res.text();
          return data;
        }
        break;
    }
  }, context);

  return data;
};
