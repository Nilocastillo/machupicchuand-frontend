/** Countries offered by the website's forms; travelers from anywhere else choose "Other". */
export const countries = [
  'Peru', 'Argentina', 'Bolivia', 'Brazil', 'Chile', 'Colombia', 'Ecuador', 'Paraguay', 'Uruguay', 'Venezuela',
  'Costa Rica', 'Guatemala', 'Mexico', 'Panama', 'Canada', 'United States', 'Germany', 'Spain', 'France', 'Italy',
  'Portugal', 'United Kingdom', 'Australia', 'China', 'Israel', 'Japan', 'Other',
] as const;

export const isCountry = (value: string) => (countries as readonly string[]).includes(value);
