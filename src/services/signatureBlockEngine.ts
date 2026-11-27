import { TrustEntityModel, StateJurisdiction } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';

export class SignatureBlockEngine {
  /**
   * Generates state-compliant signature lines, witness requirements, and notary certificates
   */
  public static generateStateNotaryBlock(
    stateCode: StateJurisdiction,
    settlors: TrustEntityModel[],
    trustees: TrustEntityModel[]
  ): string {
    const stateName = STATE_STATUTORY_PROFILES[stateCode]?.name || 'THE GOVERNING STATE';

    const settlorSignatures = settlors.map(s => `
____________________________________________________
${s.firstName} ${s.lastName}, Settlor
Address: ${s.streetAddress || '[Street Address]'}, ${s.city || '[City]'}, ${s.state || stateCode} ${s.zip || ''}
Date: ________________________
`).join('\n');

    const trusteeSignatures = trustees.map(t => `
____________________________________________________
${t.firstName} ${t.lastName}, ${t.isCorporateEntity ? 'Authorized Fiduciary Officer' : 'Primary Trustee'}
${t.isCorporateEntity ? `Title: Trust Officer, ${t.lastName}` : ''}
Address: ${t.streetAddress || '[Street Address]'}, ${t.city || '[City]'}, ${t.state || stateCode} ${t.zip || ''}
Date: ________________________
`).join('\n');

    let stateSpecificBlock = '';

    if (stateCode === 'CA') {
      stateSpecificBlock = `
+---------------------------------------------------------------------------------------------------+
|  MANDATORY STATUTORY NOTARIAL WARNING BOX (CALIFORNIA CIVIL CODE § 1189 / PROB. CODE § 15200)    |
|                                                                                                   |
|  A notary public or other officer completing this certificate verifies only the identity of      |
|  the individual who signed the document to which this certificate is attached, and not the       |
|  truthfulness, accuracy, or validity of that document.                                            |
+---------------------------------------------------------------------------------------------------+

STATE OF CALIFORNIA       )
COUNTY OF _______________ ) ss.

On this _____ day of _______________, 20____, before me, _____________________________________, Notary Public,
personally appeared ${settlors.map(s => `${s.firstName} ${s.lastName}`).join(' and ')} and ${trustees.map(t => `${t.firstName} ${t.lastName}`).join(' and ')},
who proved to me on the basis of satisfactory evidence to be the person(s) whose name(s) is/are subscribed to
the within instrument and acknowledged to me that he/she/they executed the same in his/her/their authorized
capacity(ies), and that by his/her/their signature(s) on the instrument the person(s), or the entity upon behalf
of which the person(s) acted, executed the instrument.

I certify under PENALTY OF PERJURY under the laws of the State of California that the foregoing paragraph is true and correct.

WITNESS my hand and official seal.

____________________________________________________
Notary Public Signature                                    [NOTARIAL SEAL]
My Commission Expires: _____________________________
`;
    } else if (stateCode === 'FL') {
      stateSpecificBlock = `
STATUTORY TWO-WITNESS ATTESTATION (FLORIDA STATUTES § 736.0403(2)(b))
The execution of a trust with testamentary aspects must strictly follow the formalities of a Florida Last Will:

Signed, sealed, published, and declared by the Settlor as and for their Trust Agreement, in the presence of us,
who at Settlor's request, in Settlor's presence, and in the presence of each other, have subscribed our names as witnesses:

FIRST WITNESS:                                         SECOND WITNESS:
_________________________________________________      _________________________________________________
Signature of Witness #1                                Signature of Witness #2

_________________________________________________      _________________________________________________
Printed Name of Witness #1                             Printed Name of Witness #2

_________________________________________________      _________________________________________________
Residing at (City, State, Zip)                         Residing at (City, State, Zip)

STATE OF FLORIDA          )
COUNTY OF _______________ ) ss.

Sworn to (or affirmed) and subscribed before me by means of [_] physical presence or [_] online notarization,
this _____ day of _______________, 20____, by the Settlor and Witnesses named above.

_________________________________________________
Notary Public, State of Florida                        [NOTARIAL SEAL]
`;
    } else if (stateCode === 'NY') {
      stateSpecificBlock = `
NEW YORK STATUTORY REAL PROPERTY CONVEYANCE ACKNOWLEDGMENT (NY EPTL § 7-1.17)

STATE OF NEW YORK         )
COUNTY OF _______________ ) ss.

On the _____ day of _______________ in the year 20____, before me, the undersigned, personally appeared
${settlors.map(s => `${s.firstName} ${s.lastName}`).join(' and ')}, personally known to me or proved to me on
the basis of satisfactory evidence to be the individual(s) whose name(s) is (are) subscribed to the within
instrument and acknowledged to me that he/she/they executed the same in his/her/their capacity(ies), and that
by his/her/their signature(s) on the instrument, the individual(s), or the person upon behalf of which the
individual(s) acted, executed the instrument.

_________________________________________________
Notary Public, State of New York                       [NOTARIAL STAMP]
Registration # __________________________________
Qualified in ____________________________ County
Commission Expires: _____________________________
`;
    } else {
      stateSpecificBlock = `
STATE OF ${stateName.toUpperCase()} )
COUNTY OF _______________ ) ss.

On this _____ day of _______________, 20____, before me, the undersigned Notary Public, personally appeared
the individuals named above, known to me (or satisfactorily proven) to be the persons whose names are subscribed
to the within instrument, and acknowledged that they executed the same for the purposes therein contained.

_________________________________________________
Notary Public                                          [SEAL]
My Commission Expires: __________________________
`;
    }

    return `
====================================================================================================
SECTION: STATE-AWARE SIGNATURE & NOTARIAL ACKNOWLEDGMENT BLOCK
ANTI-ORPHAN RULE: This signature page is structurally bonded to the preceding trust articles.
====================================================================================================

IN WITNESS WHEREOF, the Settlor and the Trustee have executed this Trust Indenture on the date first written above.

SETTLOR EXECUTION:
${settlorSignatures}

TRUSTEE ACCEPTANCE OF FIDUCIARY OFFICE:
${trusteeSignatures}

${stateSpecificBlock}
`;
  }
}
