/** Base class for anything that goes wrong talking to a venue. */
export class VenueError extends Error {
  readonly venue: string;

  constructor(venue: string, message: string, options?: { cause?: unknown }) {
    super(`[${venue}] ${message}`, options);
    this.name = 'VenueError';
    this.venue = venue;
  }
}

/** A venue REST call returned a non-2xx or unusable response. */
export class VenueRequestError extends VenueError {
  readonly status: number | undefined;
  readonly url: string;

  constructor(
    venue: string,
    url: string,
    message: string,
    options?: { status?: number; cause?: unknown },
  ) {
    super(venue, message, options);
    this.name = 'VenueRequestError';
    this.url = url;
    this.status = options?.status;
  }
}

/** Configuration could not be resolved from the environment. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}
