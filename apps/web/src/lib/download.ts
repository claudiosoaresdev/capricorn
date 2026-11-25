/** Baixa um texto como arquivo (ex.: códigos de recuperação em .txt). */
export function downloadText(fileName: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'text/plain;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  // alguns navegadores leem o blob depois do clique: solta a URL mais tarde
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
