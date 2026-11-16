// Writes a small Word file (.docx) for the instruction fixtures, by zipping hand-written XML with
// fflate. It exists so that the fixtures do not depend on Word, and so that every byte in them is
// known: the document properties name no person (creator "fixture"), and nothing is embedded but
// what the caller asked for.
//
// A document is a list of blocks:
//
//   { kind: 'heading', level: 1 | 2, text }           level 1 is written in the style "Title"
//   { kind: 'para', text | runs, style? }              style: 'Warning' | 'Caution' | 'Note'
//   { kind: 'item', list, ordered, depth, text | runs } list: any number; entries with the same
//                                                      number are one Word list (it counts on),
//                                                      a new number starts again at 1
//   { kind: 'table', rows: string[][] }
//   { kind: 'picture' }                                a 1 x 1 pixel picture in its own paragraph
//
// `runs` is a list of { text, bold?, deleted?, inserted? }. "deleted" and "inserted" write tracked
// changes (a reader must drop the first and keep the second). A line break inside a text ("\n")
// is written as a soft return (Shift+Enter in Word).
import { strToU8, zipSync } from 'fflate';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const STAMP = '2026-01-01T00:00:00Z';

const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function runXml(run, state) {
  const props = run.bold ? '<w:rPr><w:b/></w:rPr>' : '';
  const tag = run.deleted ? 'w:delText' : 'w:t';
  const pieces = String(run.text)
    .split('\n')
    .map((line, index) => `${index > 0 ? '<w:br/>' : ''}<${tag} xml:space="preserve">${esc(line)}</${tag}>`)
    .join('');
  const body = `<w:r>${props}${pieces}</w:r>`;
  if (run.deleted) return `<w:del w:id="${state.change++}" w:author="fixture" w:date="${STAMP}">${body}</w:del>`;
  if (run.inserted) return `<w:ins w:id="${state.change++}" w:author="fixture" w:date="${STAMP}">${body}</w:ins>`;
  return body;
}

const runsOf = (block) => block.runs ?? [{ text: block.text ?? '' }];

function paraXml(block, props, state) {
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${runsOf(block).map((run) => runXml(run, state)).join('')}</w:p>`;
}

function tableXml(block, state) {
  const columns = Math.max(...block.rows.map((row) => row.length));
  const width = Math.floor(9000 / columns);
  const grid = Array.from({ length: columns }, () => `<w:gridCol w:w="${width}"/>`).join('');
  const border = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`;
  const rows = block.rows
    .map((row) => {
      const cells = Array.from({ length: columns }, (_, c) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${paraXml({ text: row[c] ?? '' }, '', state)}</w:tc>`);
      return `<w:tr>${cells.join('')}</w:tr>`;
    })
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`;
}

function pictureXml(state) {
  state.pictures += 1;
  const id = state.pictures;
  return (
    `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="952500" cy="952500"/><wp:docPr id="${id}" name="Picture ${id}"/>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="picture${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="rIdPicture"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="952500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  );
}

// A 1 x 1 pixel grey PNG.
const PIXEL = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='),
  (char) => char.charCodeAt(0),
);

/** The numbering part: one Word list per list number used, numbered lists counting 1. 2. 3. with a) b) c) one level in. */
function numberingXml(lists) {
  const abstract = [];
  const nums = [];
  for (const [list, ordered] of lists) {
    const levels = [0, 1, 2]
      .map((level) => {
        const indent = `<w:pPr><w:ind w:left="${720 * (level + 1)}" w:hanging="360"/></w:pPr>`;
        if (!ordered) return `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="-"/><w:lvlJc w:val="left"/>${indent}</w:lvl>`;
        const format = level === 0 ? 'decimal' : level === 1 ? 'lowerLetter' : 'lowerRoman';
        const text = level === 0 ? '%1.' : `%${level + 1})`;
        return `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/>${indent}</w:lvl>`;
      })
      .join('');
    abstract.push(`<w:abstractNum w:abstractNumId="${list}"><w:multiLevelType w:val="hybridMultilevel"/>${levels}</w:abstractNum>`);
    nums.push(`<w:num w:numId="${list}"><w:abstractNumId w:val="${list}"/></w:num>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="${W}">${abstract.join('')}${nums.join('')}</w:numbering>`;
}

const style = (id, name, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/>${extra}</w:style>`;

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="${W}">` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  style('Title', 'Title', '<w:rPr><w:b/><w:sz w:val="40"/></w:rPr>') +
  style('Heading1', 'heading 1', '<w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr>') +
  style('Heading2', 'heading 2', '<w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr>') +
  style('ListParagraph', 'List Paragraph') +
  style('Warning', 'Warning', '<w:rPr><w:b/></w:rPr>') +
  style('Caution', 'Caution') +
  style('Note', 'Note', '<w:rPr><w:i/></w:rPr>') +
  `</w:styles>`;

/**
 * @param {object[]} blocks the document, as described at the top of this file
 * @param {{ title?: string }} [options] the title written into the document properties
 * @returns {Uint8Array} the bytes of the .docx
 */
export function makeDocx(blocks, options = {}) {
  const state = { change: 1, pictures: 0 };
  const lists = new Map();
  const body = blocks
    .map((block) => {
      if (block.kind === 'heading') return paraXml(block, `<w:pStyle w:val="${block.level === 1 ? 'Title' : 'Heading2'}"/>`, state);
      if (block.kind === 'item') {
        if (!lists.has(block.list)) lists.set(block.list, block.ordered !== false);
        return paraXml(block, `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${block.depth ?? 0}"/><w:numId w:val="${block.list}"/></w:numPr>`, state);
      }
      if (block.kind === 'table') return tableXml(block, state);
      if (block.kind === 'picture') return pictureXml(state);
      if (block.kind === 'para') return paraXml(block, block.style ? `<w:pStyle w:val="${block.style}"/>` : '', state);
      throw new Error(`docx.mjs: unknown kind of block "${block.kind}"`);
    })
    .join('');

  const document =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
    `<w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const picture = state.pictures > 0;
  const types =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
    (picture ? `<Default Extension="png" ContentType="image/png"/>` : '') +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const rels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const documentRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>` +
    (picture ? `<Relationship Id="rIdPicture" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>` : '') +
    `</Relationships>`;
  const core =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${esc(options.title ?? 'Fixture')}</dc:title><dc:creator>fixture</dc:creator><cp:lastModifiedBy>fixture</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${STAMP}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${STAMP}</dcterms:modified></cp:coreProperties>`;
  const app =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>fixture</Application></Properties>`;

  const files = {
    '[Content_Types].xml': strToU8(types),
    '_rels/.rels': strToU8(rels),
    'docProps/core.xml': strToU8(core),
    'docProps/app.xml': strToU8(app),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(STYLES),
    'word/numbering.xml': strToU8(numberingXml(lists)),
    'word/_rels/document.xml.rels': strToU8(documentRels),
  };
  if (picture) files['word/media/image1.png'] = PIXEL;
  // One fixed time for every entry, so making the fixtures again gives the same bytes.
  return zipSync(files, { level: 6, mtime: new Date(2026, 0, 1, 12, 0, 0) });
}
