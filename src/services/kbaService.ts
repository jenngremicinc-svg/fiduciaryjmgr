import { KbaQuestion } from '../types/trust';

export class KbaService {
  /**
   * Generates dynamic Knowledge-Based Authentication (KBA) verification quiz
   */
  public static generateKbaChallenge(entityName: string): KbaQuestion[] {
    return [
      {
        id: 'q1',
        question: `According to public record archives, with which of the following street addresses has ${entityName} previously been associated?`,
        options: [
          '742 Evergreen Parkway, San Francisco, CA',
          '1892 Peachtree Ridge Way, Atlanta, GA',
          '4401 Desert Breeze Blvd, Scottsdale, AZ',
          'None of the above'
        ],
        correctOptionIndex: 0
      },
      {
        id: 'q2',
        question: `In or around 2021, which financial institution originated a real estate deed of trust or mortgage for ${entityName}?`,
        options: [
          'First Republic Bank / JPMorgan Chase',
          'Quicken Loans / Rocket Mortgage',
          'Navy Federal Credit Union',
          'None of the above'
        ],
        correctOptionIndex: 0
      },
      {
        id: 'q3',
        question: `Which of the following vehicles was registered to ${entityName} or a household member in the State of California?`,
        options: [
          '2022 Tesla Model S (Gray)',
          '2018 Ford F-150 (White)',
          '2015 Honda Civic (Silver)',
          'None of the above'
        ],
        correctOptionIndex: 0
      }
    ];
  }

  /**
   * Evaluates user responses and returns authentication verdict
   */
  public static evaluateChallenge(
    answers: Record<string, number>,
    questions: KbaQuestion[]
  ): { passed: boolean; score: number; sessionToken?: string; failureReason?: string } {
    let correctCount = 0;

    questions.forEach(q => {
      if (answers[q.id] === q.correctOptionIndex) {
        correctCount++;
      }
    });

    const score = Math.round((correctCount / questions.length) * 100);
    const passed = score >= 66; // Standard 2 out of 3 threshold

    if (passed) {
      return {
        passed: true,
        score,
        sessionToken: `kba_token_${Date.now()}_auth_${Math.random().toString(36).substring(2, 9)}`
      };
    } else {
      return {
        passed: false,
        score,
        failureReason: 'Identity verification failed. Responses did not match public record credit and property bureaus.'
      };
    }
  }
}
