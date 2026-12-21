// A digit prefix is part of the label. Only a wholly numeric token is a number.
export const NAME = "(?=\\d*[A-Za-z_])[A-Za-z0-9_]{1,20}";
export const CELL_NAME = "(?:(?=\\d*[A-Za-z_])[A-Za-z0-9_-]{1,20}|\\+)";
export const INDEX = "(?:\\d+|" + NAME + ")";
export const LABEL = "(?:" + CELL_NAME + "|\\d+)";
