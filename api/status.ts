export function GET(): Response {
  return Response.json({
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    gov24: Boolean(process.env.GOV24_API_KEY?.trim()),
  });
}
