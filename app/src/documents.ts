// Applis iPhone et Android : pas de lecture de documents (voir documents.web.ts). Le trombone n'existe que sur le web.
export async function texteDepuis(_fichier: File): Promise<string> {
  throw new Error('Je lis les documents sur le site michel.beer, pas encore dans les applis.');
}
