import { describe, expect, it } from 'vitest'
import { readEditorSnapshot, buildEdits, applyBlockEdits } from '../src/modules/editor/editorDocService'

describe('soft break paragraph split', () => {
    it('renders one p per line and keeps newline on write-back', async () => {
        const src = '**版本**：1.41\n**日期**：2026-12-06\n'
        const snapshot = await readEditorSnapshot(src, 1, 'test.md')
        expect(snapshot.blocks).toHaveLength(2)
        expect(snapshot.blocks[0]?.html).toContain('<strong>版本</strong>')
        expect(snapshot.blocks[0]?.html).not.toContain('<br')
        expect(snapshot.blocks[1]?.html).toContain('<strong>日期</strong>')
        expect(snapshot.blocks[1]?.html).not.toContain('<br')

        const edits = await buildEdits(src, [
            {
                start: snapshot.blocks[0]?.start ?? 0,
                end: snapshot.blocks[0]?.end ?? 0,
                htmls: ['<p><strong>版本</strong>：1.42</p>'],
            },
        ])
        expect(applyBlockEdits(src, edits)).toBe('**版本**：1.42\n**日期**：2026-12-06\n')
    })
})
