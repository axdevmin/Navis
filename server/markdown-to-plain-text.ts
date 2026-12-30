import showdown from "showdown";
import { htmlToText } from "./html-to-text";

export const markdownToPlainText = (text: string) => {
  const converter = new showdown.Converter({
    tables: true,
  });

  return htmlToText(converter.makeHtml(text)).trimStart();
};

export const shortenText =
  (length: number, delimiter = " ", appendix = "...") =>
  (text: string) => {
    if (text.length <= length) return text;

    let trimmedStr = text.substr(0, length + delimiter.length);

    const lastDelimiterIndex = trimmedStr.lastIndexOf(delimiter);
    if (lastDelimiterIndex >= 0)
      trimmedStr = trimmedStr.substr(0, lastDelimiterIndex);

    if (trimmedStr) trimmedStr += appendix;
    return trimmedStr;
  };
