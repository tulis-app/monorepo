import {
  BaseCommitError,
  GitSetupError,
  NoProdRefError,
  TeamFileUseError,
  UnclearProdBranchError,
} from "@tulis-app/pena";
import { CheckFileError } from "./commands/check-result.js";
import { DiscoverReviewFileError } from "./commands/discover-errors.js";
import {
  baseCommitErrorMessage,
  checkFileErrorMessage,
  gitMissingMessage,
  missingFolderMessage,
  missingNamedFolderMessage,
  noProdRefMessage,
  notGitRepoMessage,
  repoRefusedMessage,
  reviewFileErrorMessage,
  teamFileMessage,
  unexpectedErrorMessage,
} from "./messages.js";
import { unclearProdBranchMessage } from "./setup-messages.js";
import { PLAIN_STYLE, type Style } from "./style.js";

/** The current folder, or a folder given on the command line, is missing or is not a folder. */
export class MissingFolderError extends Error {
  /** The folder as typed, when it came from the command line. */
  readonly folder: string | undefined;

  constructor(folder?: string) {
    super("The current folder cannot be opened.");
    this.name = "MissingFolderError";
    this.folder = folder;
  }
}

/** The current folder is not inside a git repo. */
export class NotGitRepoError extends Error {
  /** Git's first stderr line, already safe; undefined when it said nothing. */
  readonly gitSaid: string | undefined;

  constructor(gitSaid: string | undefined) {
    super("The current folder is not a git repo.");
    this.name = "NotGitRepoError";
    this.gitSaid = gitSaid;
  }
}

/** Git will not use the repo, because another user owns its folder. */
export class RepoRefusedError extends Error {
  /** The folder as git wrote it; undefined when it can't be read back. */
  readonly folder: string | undefined;

  constructor(folder: string | undefined) {
    super("Git blocks this folder.");
    this.name = "RepoRefusedError";
    this.folder = folder;
  }
}

/** The text to print on stderr for an error. Never a stack trace. */
export function errorMessage(
  error: unknown,
  style: Style = PLAIN_STYLE,
): string {
  if (error instanceof CheckFileError) {
    return checkFileErrorMessage(error.problem, error.argument);
  }
  if (error instanceof BaseCommitError) {
    return baseCommitErrorMessage(error.reason, error.typed);
  }
  if (error instanceof DiscoverReviewFileError) {
    return reviewFileErrorMessage(error.path, error.reason);
  }
  if (error instanceof MissingFolderError) {
    return error.folder === undefined
      ? missingFolderMessage()
      : missingNamedFolderMessage(error.folder);
  }
  if (error instanceof NotGitRepoError) {
    return notGitRepoMessage(error.gitSaid, style);
  }
  if (error instanceof RepoRefusedError) {
    return repoRefusedMessage(error.folder);
  }
  if (error instanceof NoProdRefError) {
    return noProdRefMessage(error);
  }
  if (error instanceof GitSetupError) {
    return gitMissingMessage(error);
  }
  if (error instanceof TeamFileUseError) {
    return teamFileMessage(error);
  }
  if (error instanceof UnclearProdBranchError) {
    return unclearProdBranchMessage();
  }
  return unexpectedErrorMessage(error);
}
