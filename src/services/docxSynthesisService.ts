import { Document, Paragraph, TextRun, HeadingLevel, AlignmentType, Packer, BorderStyle } from 'docx';
import { TrustModel } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';
import { SignatureBlockEngine } from './signatureBlockEngine';

export class DocxSynthesisService {
  /**
   * Compiles the trust into an editable Microsoft Word (.docx) file with institutional law firm styles
   */
  public static async generateDocxBlob(trust: TrustModel): Promise<Blob> {
    const state = STATE_STATUTORY_PROFILES[trust.governingLawState] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;
    const settlors = trust.entities.filter(e => e.role === 'SETTLOR');
    const trustees = trust.entities.filter(e => e.role === 'PRIMARY_TRUSTEE');
    const successors = trust.entities.filter(e => e.role === 'SUCCESSOR_TRUSTEE').sort((a, b) => a.priority - b.priority);
    const beneficiaries = trust.entities.filter(e => e.role === 'BENEFICIARY');
    const remaindermen = trust.entities.filter(e => e.role === 'REMAINDERMAN');

    const settlorNames = settlors.map(s => `${s.firstName} ${s.lastName}`).join(', ');
    const trusteeNames = trustees.map(t => `${t.firstName} ${t.lastName}${t.isCorporateEntity ? ' (Corporate Fiduciary)' : ''}`).join(', ');
    const successorNames = successors.map(s => `${s.firstName} ${s.lastName} (Priority #${s.priority})`).join(', ');
    const beneficiaryNames = beneficiaries.map(b => `${b.firstName} ${b.lastName}`).join(', ');
    const remainderNames = remaindermen.map(r => `${r.firstName} ${r.lastName}`).join(', ');

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              margin: {
                top: 1440, // 1 inch = 1440 twips
                bottom: 1440,
                left: 1440,
                right: 1440
              }
            }
          },
          children: [
            // Title
            new Paragraph({
              text: trust.name.toUpperCase(),
              heading: HeadingLevel.TITLE,
              alignment: AlignmentType.CENTER,
              spacing: { after: 200 }
            }),

            new Paragraph({
              text: `A ${trust.type.replace(/_/g, ' ')} GOVERNED BY THE LAWS OF THE STATE OF ${state.name.toUpperCase()}`,
              alignment: AlignmentType.CENTER,
              spacing: { after: 400 }
            }),

            new Paragraph({
              text: `Statutory Baseline: ${state.governingCodeName}`,
              alignment: AlignmentType.CENTER,
              spacing: { after: 600 }
            }),

            // Article I
            new Paragraph({
              text: 'ARTICLE I: DECLARATION OF TRUST & PARTIES',
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 300, after: 150 }
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `This Trust Indenture is entered into this date by and between the Settlor, ${settlorNames}, and the Acting Trustee, ${trusteeNames}. The Settlor hereby conveys and delivers to the Trustee the initial trust corpus described in Schedule A, to be held in trust under ${state.probateCodeRef}.`,
                  size: 24
                })
              ],
              spacing: { after: 200 }
            }),
            new Paragraph({
              children: [
                new TextRun({ text: `Primary Income Beneficiaries: ${beneficiaryNames || 'Named Family Beneficiaries'}. `, bold: true }),
                new TextRun({ text: `Remainder Beneficiaries: ${remainderNames || 'Descendants Per Stirpes'}. `, bold: true })
              ],
              spacing: { after: 200 }
            }),
            new Paragraph({
              children: [
                new TextRun({ text: `Succession Sequence: ${successorNames || 'Successor Trustees'}.` })
              ],
              spacing: { after: 300 }
            }),

            // Article II
            new Paragraph({
              text: 'ARTICLE II: FIDUCIARY DISTRIBUTION & HEMS STANDARDS',
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 300, after: 150 }
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: trust.distributionRule.customClause 
                    ? `B2B CUSTOM DISTRIBUTION PROVISION: ${trust.distributionRule.customClause}`
                    : `The Trustee shall distribute to or for the benefit of the Beneficiary so much of the net income and principal as necessary for the Beneficiary's Health, Education, Maintenance, and Support (the "HEMS Standard") under IRC § 2041(b)(1)(A). In no event shall an interested trustee exercise discretion to discharge personal legal obligations.`,
                  size: 24
                })
              ],
              spacing: { after: 300 }
            }),

            // Article III
            new Paragraph({
              text: 'ARTICLE III: UNIFORM PRINCIPAL AND INCOME ACT (UFIPA) ACCOUNTING',
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 300, after: 150 }
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: 'The Trustee shall strictly maintain separate Principal and Income sub-ledgers. Corporate cash dividends and rents shall be credited exclusively to Income; stock sale proceeds and property liquidations shall be credited to Principal. Fiduciary management fees shall be apportioned fifty percent (50%) to Income and fifty percent (50%) to Principal in accordance with UFIPA § 501 and § 502.',
                  size: 24
                })
              ],
              spacing: { after: 300 }
            }),

            // Article IV
            new Paragraph({
              text: 'ARTICLE IV: RULE AGAINST PERPETUITIES (RAP) TERMINATION',
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 300, after: 150 }
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: state.rapRule.sampleRAPClause,
                  size: 24
                })
              ],
              spacing: { after: 300 }
            }),

            // Article V
            new Paragraph({
              text: 'ARTICLE V: UNIFORM PRUDENT INVESTOR ACT (UPIA) POWERS',
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 300, after: 150 }
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `The Trustee shall manage all trust holdings under the Modern Portfolio Theory standard of ${state.upiaRef}. The Trustee is granted full statutory authority to sell, lease, borrow, pledge, exchange, and vote corporate proxies without prior judicial approval.`,
                  size: 24
                })
              ],
              spacing: { after: 300 }
            }),

            // Specialized Provisions Article (if applicable)
            ...(trust.type === 'CRUT' ? [
              new Paragraph({
                text: 'ARTICLE VI: CHARITABLE REMAINDER UNITRUST (IRC § 664)',
                heading: HeadingLevel.HEADING_1,
                spacing: { before: 300, after: 150 }
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `In each taxable year, the Trustee shall pay to the Income Beneficiary a Unitrust amount equal to exactly ${trust.crutPayoutPercentage || 5}% of the net fair market value of trust assets valued annually on January 1st. Upon termination, all remaining principal shall vest cleanly in the designated 501(c)(3) charitable organization.`,
                    size: 24
                  })
                ],
                spacing: { after: 300 }
              })
            ] : []),

            ...(trust.type === 'GRAT' ? [
              new Paragraph({
                text: 'ARTICLE VI: GRANTOR RETAINED ANNUITY INTEREST (IRC § 2702)',
                heading: HeadingLevel.HEADING_1,
                spacing: { before: 300, after: 150 }
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `The Trust shall terminate ${trust.gratTermYears || 2} years from execution. The Trustee shall pay the Grantor an annual annuity calculated using the IRS Section 7520 hurdle rate (${trust.gratHurdleRate || 5.2}%). Appreciation exceeding the hurdle rate passes to Remainder Beneficiaries transfer-tax free.`,
                    size: 24
                  })
                ],
                spacing: { after: 300 }
              })
            ] : []),

            ...(trust.type === 'QPRT' ? [
              new Paragraph({
                text: 'ARTICLE VI: QUALIFIED PERSONAL RESIDENCE RETAINED USE',
                heading: HeadingLevel.HEADING_1,
                spacing: { before: 300, after: 150 }
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `The Settlor retains the un-assignable right to reside in and occupy the real property specified in Schedule A rent-free for a fixed term of ${trust.qprtTermYears || 10} years under Treas. Reg. § 25.2702-5. Trust holdings are restricted to a single personal residence and temporary maintenance funds.`,
                    size: 24
                  })
                ],
                spacing: { after: 300 }
              })
            ] : []),

            ...(trust.type === 'CREDIT_SHELTER' ? [
              new Paragraph({
                text: 'ARTICLE VI: CREDIT SHELTER / AB SUB-TRUST ALLOCATION',
                heading: HeadingLevel.HEADING_1,
                spacing: { before: 300, after: 150 }
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'Upon the death of the first spouse, the Trustee shall segregate assets into Trust A (Marital Trust, capturing the unlimited marital deduction) and Trust B (Credit Shelter / Bypass Trust, capturing the state and federal estate tax exemption).',
                    size: 24
                  })
                ],
                spacing: { after: 300 }
              })
            ] : []),

            ...(trust.type === 'QTIP' ? [
              new Paragraph({
                text: 'ARTICLE VI: QUALIFIED TERMINABLE INTEREST PROPERTY (IRC § 2056(b)(7))',
                heading: HeadingLevel.HEADING_1,
                spacing: { before: 300, after: 150 }
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'The surviving Spouse shall receive all net income at least annually for life. No person may divert principal to any other beneficiary during the spouse’s lifetime. All assets must remain productive of income. Remainder interests are irrevocably locked to the Settlor’s initial designated heirs.',
                    size: 24
                  })
                ],
                spacing: { after: 300 }
              })
            ] : []),

            // Fiduciary Allowances Article
            ...(trust.allowances && trust.allowances.some(a => a.isEnabled) ? [
              new Paragraph({
                text: 'ARTICLE VII: STATUTORY FIDUCIARY ALLOWANCES & POWERS',
                heading: HeadingLevel.HEADING_1,
                spacing: { before: 300, after: 150 }
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Active Allowances: ${trust.allowances.filter(a => a.isEnabled).map(a => `${a.type.replace(/_/g, ' ')}${a.maxAnnualPercentage ? ` (Max: ${a.maxAnnualPercentage}%)` : ''}`).join(' • ')}. Beneficiary principal invasions are strictly subject to IRC § 2041(b)(2) 5-and-5 statutory ceilings.`,
                    size: 24
                  })
                ],
                spacing: { after: 300 }
              })
            ] : []),

            // Execution & Notary
            new Paragraph({
              text: 'SIGNATURE & NOTARIAL ACKNOWLEDGMENT (ANTI-ORPHAN BOND)',
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 400, after: 200 }
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: SignatureBlockEngine.generateStateNotaryBlock(trust.governingLawState, settlors, trustees),
                  size: 20,
                  font: 'Courier New'
                })
              ]
            })
          ]
        }
      ]
    });

    return await Packer.toBlob(doc);
  }

  /**
   * Helper to trigger download of .docx directly in the browser
   */
  public static async downloadDocx(trust: TrustModel): Promise<void> {
    const blob = await this.generateDocxBlob(trust);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${trust.name.replace(/\s+/g, '_')}_B2B_PROFESSIONAL_DRAFT.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
