import { strToU8, zipSync } from 'fflate'
import { expect, test } from 'vitest'
import { leggiCsv, leggiFogli } from './file'

// Il più piccolo Excel possibile, creato qui: nella repository non entrano file veri.
function excel(righe: (string | number)[][]) {
  const celle = righe
    .map((r, i) => {
      const riga = r.map((v, j) => {
        const posto = `${String.fromCharCode(65 + j)}${i + 1}`
        return typeof v === 'number'
          ? `<c r="${posto}"><v>${v}</v></c>`
          : `<c r="${posto}" t="inlineStr"><is><t>${v}</t></is></c>`
      })
      return `<row r="${i + 1}">${riga.join('')}</row>`
    })
    .join('')
  const spazio = 'http://schemas.openxmlformats.org'
  const file = {
    'xl/workbook.xml': `<workbook xmlns="${spazio}/spreadsheetml/2006/main" xmlns:r="${spazio}/officeDocument/2006/relationships"><sheets><sheet name="Prova" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${spazio}/package/2006/relationships"><Relationship Id="rId1" Type="${spazio}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${spazio}/spreadsheetml/2006/main"><sheetData>${celle}</sheetData></worksheet>`,
  }
  return zipSync(Object.fromEntries(Object.entries(file).map(([n, t]) => [n, strToU8(t)])))
}
const blob = (...parti: (string | Uint8Array | number[])[]) =>
  new Blob(parti.map((p) => (typeof p === 'string' ? p : new Uint8Array(p))))

test('legge un file Excel', async () => {
  const righe = [
    ['Squadra Uno', 'costo'],
    ['Rossi', 10],
  ]
  expect(await leggiFogli(blob(excel(righe)))).toEqual([righe])
})

test('legge un CSV, anche con gli accenti di Excel in italiano', async () => {
  const attese = [
    ['Nome', 'Costo'],
    ['Dodò', '15'],
  ]
  expect((await leggiFogli(blob('Nome;Costo\r\nDodò;15')))[0]).toEqual(attese)
  expect((await leggiFogli(blob('Nome;Costo\nDod', [0xf2], ';15')))[0]).toEqual(attese)
})

test('nel CSV le virgolette proteggono separatori e a capo', () => {
  expect(leggiCsv('a,b\n"x, ""y""\nz",2')).toEqual([
    ['a', 'b'],
    ['x, "y"\nz', '2'],
  ])
})

test('spiega perché un file non si legge', async () => {
  await expect(leggiFogli(blob([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow('vecchio file .xls')
  await expect(leggiFogli(blob('PK rovinato'))).rejects.toThrow('non si apre')
  await expect(leggiFogli(blob([0xff, 0xd8, 0, 1]))).rejects.toThrow('non è un file Excel o CSV')
  await expect(leggiFogli(blob())).rejects.toThrow('non è un file Excel o CSV')
})
