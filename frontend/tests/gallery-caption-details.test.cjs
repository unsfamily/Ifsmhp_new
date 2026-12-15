const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

describe('galleryCaptionDetails', () => {
  it('strips a repeated leading name so only details remain', async () => {
    const { galleryCaptionDetails } = await import(
      pathToFileURL(path.join(__dirname, '../src/components/gallery/galleryCaptionDetails.ts')).href
    );
    assert.equal(
      galleryCaptionDetails(
        'DR SURESH SATHYANARAYAN',
        'DR SURESH SATHYANARAYAN FOUNDER - IFSMHP, INDIA, CEO',
      ),
      'FOUNDER - IFSMHP, INDIA, CEO',
    );
    assert.equal(
      galleryCaptionDetails(
        'Dr Vincent Vashanthan',
        'DR VINCENT VASHANTHAN MPT (ORTHO & SPORTS)., MSC (PSY).',
      ),
      'MPT (ORTHO & SPORTS)., MSC (PSY).',
    );
    assert.equal(
      galleryCaptionDetails('DR SURESH SATHYANARAYAN', 'FOUNDER - IFSMHP'),
      'FOUNDER - IFSMHP',
    );
    assert.equal(galleryCaptionDetails('DR SURESH', 'DR SURESH'), '');
  });
});
