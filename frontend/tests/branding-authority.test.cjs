const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const AUTHORITY = 'International Forum of Scientists and Mental Health Professionals';
const LEGACY = 'International Forum for Scientists and Mental Health Professionals';

describe('public branding authority', () => {
  it('keeps Forum of Scientists in public event schema and ceremony programme sources', () => {
    const schema = fs.readFileSync(path.join(__dirname, '../src/domain/publicEventSchema.ts'), 'utf8');
    const ceremony = fs.readFileSync(path.join(__dirname, '../src/domain/ceremonyProgramme.ts'), 'utf8');
    const home = fs.readFileSync(path.join(__dirname, '../src/pages/public/HomePage.tsx'), 'utf8');
    const events = fs.readFileSync(path.join(__dirname, '../src/pages/public/EventsPage.tsx'), 'utf8');
    const announcement = fs.readFileSync(path.join(__dirname, '../src/components/awards/AwardAnnouncementDialog.tsx'), 'utf8');
    const orgTree = fs.readFileSync(path.join(__dirname, '../src/components/awards/MaharashtraOrgTree.tsx'), 'utf8');

    assert.match(schema, new RegExp(`ORGANIZER_NAME = '${AUTHORITY}'`));
    assert.doesNotMatch(schema, new RegExp(LEGACY));

    assert.equal((ceremony.match(new RegExp(AUTHORITY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, 2);
    assert.doesNotMatch(ceremony, new RegExp(LEGACY));

    assert.match(home, new RegExp(AUTHORITY));
    assert.doesNotMatch(home, /View Published Research Papers/);
    assert.match(home, /Are you a professional ready to contribute to global scientific excellence\?/);

    assert.match(events, /showPastArchive/);
    assert.match(events, /pastTotal/);
    assert.match(events, /\{showPastArchive && \(/);

    assert.match(announcement, /from '..\/..\/assets\/images\/logo\.webp'/);
    assert.doesNotMatch(announcement, /suresh-sathyanarayanan\.png|cro-signature\.png/);
    assert.match(orgTree, new RegExp(`${AUTHORITY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(IFSMHP\\)`));
    assert.doesNotMatch(orgTree, new RegExp(LEGACY));
  });
});
