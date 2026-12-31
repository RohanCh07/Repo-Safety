/** Find the repo link in what another app shared. Apps put it in different fields, often with text around it. */
export function findRepoLink(fields: (string | null)[]): string | undefined {
  for (const field of fields) {
    const link = /https?:\/\/(www\.)?(github\.com|gitlab\.com|bitbucket\.org)\/[^\s"'<>]+/i.exec(field ?? "")?.[0];
    if (link) return link.replace(/[).,;!?]+$/, "");
  }
  return fields.find((f) => f?.trim())?.trim().slice(0, 500);
}
