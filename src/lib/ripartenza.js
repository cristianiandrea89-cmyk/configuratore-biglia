// "Ripartenza": una nuova offerta precompilata partendo da una vecchia (dell'app o dell'archivio Word).
// Le voci vengono ritrovate nella versione ATTIVA del modello, quindi con i prezzi del listino attuale.
import { normalizza } from './normalizza.js'

const chiaveDesc = (testo) => normalizza(testo || '').slice(0, 80)

// richieste: [{ codice, gruppo, descrizione, quantita }] -> voci del modello attuale + quelle non più trovate.
export function abbinaVoci(richieste, vociModello) {
  const scelte = new Map() // id voce -> quantità
  const mancanti = []
  for (const r of richieste) {
    const conCodice = r.codice ? vociModello.filter((v) => v.codice === r.codice) : []
    const voce =
      conCodice.find((v) => (v.gruppo || '') === (r.gruppo || '')) ||
      conCodice[0] ||
      vociModello.find((v) => chiaveDesc(v.descrizione) === chiaveDesc(r.descrizione))
    if (voce) scelte.set(voce.id, r.quantita || 1)
    else mancanti.push(r.descrizione)
  }
  return { scelte, mancanti }
}

// Offerte dell'archivio: le voci si riconoscono dal testo (codice a catalogo o inizio della descrizione).
// Restituisce le richieste per abbinaVoci, oppure null se il documento sembra la copia dell'intero listino.
export function richiesteDaTesto(righe, vociModello) {
  const righeNorm = righe.map((r) => normalizza(r))
  const testoNorm = righeNorm.join('')
  const viste = new Set()
  const richieste = []
  for (const v of vociModello) {
    const codice = v.codice ? normalizza(v.codice) : ''
    const cerca = codice.length >= 6 ? codice : normalizza(v.descrizione).slice(0, 60)
    if (cerca.length < (codice.length >= 6 ? 6 : 25) || !testoNorm.includes(cerca)) continue
    if (viste.has(cerca)) continue
    viste.add(cerca)
    // Quantità: "N. 2 T134-00089C ..." sulla riga che contiene la voce.
    const i = righeNorm.findIndex((r) => r.includes(cerca))
    const quantita = Number(righe[i]?.match(/^\W*N[.°]?\s*(\d{1,2})\s/i)?.[1]) || 1
    richieste.push({ codice: v.codice || null, gruppo: v.gruppo, descrizione: v.descrizione, quantita })
  }
  return richieste.length > vociModello.length * 0.5 ? null : richieste
}
