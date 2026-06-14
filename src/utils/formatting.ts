/**
 * Message formatting, truncation, and display helpers for Discord content.
 */

const DISCORD_MAX_MESSAGE_LENGTH = 2000;
const TRUNCATION_SUFFIX = '…';

/**
 * Truncates a message to Discord's character limit (2000 by default).
 * Appends "…" if the content was truncated.
 */
export function truncateMessage(content: string, maxLength: number = DISCORD_MAX_MESSAGE_LENGTH): string {
  if (content.length <= maxLength) {
    return content;
  }
  return content.slice(0, maxLength - TRUNCATION_SUFFIX.length) + TRUNCATION_SUFFIX;
}

/**
 * Formats a channel object into Discord's "#channel-name" display format.
 */
export function extractChannelName(channel: { name: string; type: number }): string {
  return `#${channel.name}`;
}

/**
 * Converts an ISO 8601 timestamp string to a human-readable format.
 */
export function formatTimestamp(timestamp: string): string {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) {
    return timestamp;
  }
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

/**
 * Formats a Discord API error into a human-readable message.
 * Handles rate limits (429) and permission errors (403) specifically.
 */
export function formatDiscordError(error: unknown): string {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status: number }).status;
    if (status === 429) {
      return 'Discord rate limited — try again in a moment';
    }
    if (status === 403) {
      return 'Bot lacks permission for this action';
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Unknown error';
}
