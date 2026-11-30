/**
 * The domain events modules use to react to each other's writes (ADR-0001). They stay inside the API process,
 * so a listener can run again or not at all, and has to cope with both.
 */
export const DOMAIN_EVENTS = {
  /** An account was created. */
  userRegistered: 'user.registered',
} as const;

export type DomainEventPayloads = {
  [DOMAIN_EVENTS.userRegistered]: { userId: string };
};
