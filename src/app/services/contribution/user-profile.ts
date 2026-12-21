
export interface Contributions {
  nbPublications: number;
  nbComments: number;
  nbRates: number;
}

export const ContributionsLevels = [1, 5, 10, 20, 35, 50, 100];

export interface UserProfile extends Contributions {
  alias?: string;
  avatar?: string;
}
