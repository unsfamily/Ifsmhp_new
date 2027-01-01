const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

describe('public layout award announcement', () => {
  it('does not mount AwardAnnouncementDialog on public pages', () => {
    const layout = fs.readFileSync(path.join(__dirname, '../src/layouts/PublicLayout.tsx'), 'utf8');
    assert.doesNotMatch(layout, /AwardAnnouncementDialog/);
    assert.doesNotMatch(layout, /Enter the site/);
  });

  it('keeps the awards pages and the announcement dialog component', () => {
    const app = fs.readFileSync(path.join(__dirname, '../src/App.tsx'), 'utf8');
    assert.match(app, /path="awards\/second-international"/);
    assert.match(app, /path="awards\/second-international\/register"/);
    assert.match(app, /path="awards\/second-international\/committe"/);
    assert.match(app, /path="awards\/second-international\/gallery"/);
    assert.match(app, /path="awards\/second-international\/nominate"/);
    assert.equal(
      fs.existsSync(path.join(__dirname, '../src/pages/public/SecondInternationalAwardsPage.tsx')),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(__dirname, '../src/components/awards/AwardAnnouncementDialog.tsx')),
      true,
    );
  });
});
