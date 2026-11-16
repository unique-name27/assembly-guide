/**
 * Turns a failure to open a guide into words a person can act on: what happened, what was tried,
 * and what to do next.
 */
import { BundleError } from '../engine/loader';
import { WebGLUnavailableError } from '../engine/stage';

export interface Problem {
  title: string;
  message: string;
  /** Addresses that were asked for, shown as a list. */
  tried: string[];
  hint: string | null;
}

export function describeProblem(error: unknown, guideId: string): Problem {
  if (error instanceof WebGLUnavailableError) {
    return {
      title: '3D graphics are not available',
      message: 'This browser could not start 3D graphics (WebGL), which the guide needs to show the model.',
      tried: [],
      hint: 'Try a current version of Chrome, Edge, Firefox or Safari. If you already use one, switch on hardware acceleration in its settings and reload this page.',
    };
  }
  if (error instanceof BundleError && error.kind === 'missing') {
    return {
      title: `We could not find the guide "${guideId}"`,
      message: error.message,
      tried: error.tried.map((url) => new URL(url, document.baseURI).href),
      hint: 'Guide links end in #/g/ followed by the name of the guide. Check the link you were given, or ask whoever sent it for a new one.',
    };
  }
  if (error instanceof BundleError && error.kind === 'unreachable') {
    return {
      title: `The guide "${guideId}" could not be downloaded`,
      message: error.message,
      tried: error.tried.map((url) => new URL(url, document.baseURI).href),
      hint: 'Check your internet connection, then reload this page. If it still does not open, the site that holds the guide may be having trouble; try again in a few minutes.',
    };
  }
  if (error instanceof BundleError) {
    return {
      title: `The guide "${guideId}" cannot be shown`,
      message: error.message,
      tried: error.tried.map((url) => new URL(url, document.baseURI).href),
      hint: 'This needs the person who published the guide to convert and publish it again.',
    };
  }
  return {
    title: 'Something went wrong while opening the guide',
    message: error instanceof Error ? error.message : String(error),
    tried: [],
    hint: 'Reloading the page often fixes this.',
  };
}
