/**
 * @license https://github.com/Intermesh/goui/blob/main/LICENSE MIT License
 * @copyright Copyright 2023 Intermesh BV
 * @author Merijn Schering <mschering@intermesh.nl>
 */

interface Line {
	/** Offset of the line in the body */
	start: number,
	/** The source of the line, with tags */
	html: string,
	/** The text of the line without tags and with collapsed white space */
	text: string
}

/**
 * Class names and ids of the elements that mail clients put around the quote of a reply or forward.
 * A leading "x_" (added by Outlook web) is ignored and names match as a prefix, like "yahoo_quoted_1234".
 */
const QUOTE_CONTAINERS = [
	"gmail_quote", // Gmail
	"moz-cite-prefix", // Thunderbird
	"moz-forward-container", // Thunderbird forward
	"yahoo_quoted", // Yahoo
	"divrplyfwdmsg", // Outlook
	"appendonsend", // Outlook
	"stopspelling", // Outlook web
	"mail-editor-reference-message-container", // New Outlook
	"ms-outlook-mobile-reference-message", // Outlook mobile
	"outlookmessageheader", // Old Outlook
	"protonmail_quote", // Proton Mail
	"zmail_extra", // Zoho
	"reply-intro", // Superhuman
];

/**
 * Keys that start the header block of a quoted message, like "From: John <john@example.com>"
 */
const FROM_KEYS = new Set([
	"from", "van", "von", "de", "da", "od", "från", "fra", "lähettäjä", "kimden", "feladó", "от", "від", "afzender",
	"absender", "expéditeur", "remitente", "mittente", "remetente", "sender", "发件人", "寄件者", "差出人"
]);

/**
 * Other keys of a quoted header block
 */
const HEADER_KEYS = new Set([
	"sent", "date", "to", "cc", "bcc", "subject", "reply-to",
	"verzonden", "datum", "aan", "onderwerp", "verstuurd", "kopie",
	"gesendet", "an", "betreff",
	"envoyé", "à", "objet", "date d'envoi", "sujet",
	"enviado", "fecha", "para", "asunto",
	"inviato", "data", "a", "oggetto",
	"enviada", "assunto",
	"skickat", "till", "ämne", "kopia",
	"sendt", "til", "emne",
	"wysłano", "do", "temat", "dw",
	"lähetetty", "vastaanottaja", "aihe",
	"tarih", "kime", "konu",
	"dátum", "címzett", "tárgy",
	"отправлено", "кому", "тема",
	"发送时间", "收件人", "主题", "寄件日期", "收件者", "主旨", "送信日時", "宛先", "件名"
]);

/**
 * Verbs of an attribution line like "On Mon, 2 Dec 2024, John wrote:"
 */
const WROTE = "wrote|writes|schreef|geschreven|schrieb|geschrieben|a écrit|escribió|ha scritto|escreveu|skrev|napisał|napisała|kirjoitti|napsal|napísal|írta|έγραψε|написал|написала|написав|yazdı";

/**
 * First words of an attribution line
 */
const ATTRIBUTION_START = /^(on|op|am|le|el|il|em|den|dne|dňa|w dniu|pe|på|tor|ons|mån|tis|fre|lör|sön)(?![\p{L}])/iu;

const attributionVerb = new RegExp("(?<![\\p{L}])(" + WROTE + ")(?![\\p{L}])", "iu"),
	attributionEnd = new RegExp("(?<![\\p{L}])(" + WROTE + ")(\\s+het volgende)?\\s*:$", "iu"),
	attributionVerbOnly = new RegExp("^(" + WROTE + ")\\s*:$", "iu");

const separator = /^[-_=*\s]*(original message|oorspronkelijk bericht|oorspronkelijk e-?mailbericht|oorspronkelijke e-?mail|ursprüngliche nachricht|message d'origine|message original|mensaje original|messaggio originale|mensagem original|ursprungligt meddelande|opprinnelig melding|oprindelig meddelelse|oryginalna wiadomość|wiadomość oryginalna|alkuperäinen viesti|forwarded message|forwarded mail|doorgestuurd bericht|doorgestuurde e-?mail|weitergeleitete nachricht|message transféré|mensaje reenviado|messaggio inoltrato|mensagem encaminhada|vidarebefordrat meddelande|videresendt melding|videresendt meddelelse|reply message)[-_=*\s]*$/iu,
	forwardStart = /^(begin forwarded message|begin doorgestuurd bericht|anfang der weitergeleiteten nachricht|début du message réexpédié|inicio del mensaje reenviado|inizio messaggio inoltrato|início da mensagem reencaminhada)\s*:$/iu,
	// A line of dashes or underscores, like the line Outlook puts above the header in plain text
	separatorLine = /^[-_=]{5,}/,
	headerLine = /^\*?([\p{L}][\p{L}\-' ]{0,24}?)\s*(:\*?(\s|$)|：)/u,
	email = /[\p{L}0-9._\-+&']+@[\p{L}0-9.\-_]+\.[\p{L}]{2,}/u,
	year = /(?<![\d+])(19|20)\d\d(?!\d)/,
	tag = /<!--[\s\S]*?-->|<\/?[a-z][\w:-]*(\s[^>]*)?\/?>/gi;

/**
 * Splits the quote of a replied or forwarded mail from the new text
 *
 * It finds the start of the quote by:
 *
 * - The elements mail clients put around a quote, like Gmail's "gmail_quote" and Outlook's "divRplyFwdMsg"
 * - A header block, like "From: ...", "Sent: ...", "Subject: ..." in many languages
 * - Separators, like "-----Original Message-----"
 * - Attribution lines, like "On Mon, 2 Dec 2024, John <john@example.com> wrote:"
 * - Blockquotes and lines starting with ">", with the attribution line above it
 *
 * The first of these that leaves text above it is the start of the quote.
 *
 * @category Utility
 */
export class QuoteStripper {

	private bodyWithoutQuote?: string
	private quote?: string
	private lines?: Line[]

	constructor(readonly body: string) {
	}

	/**
	 * Get the body without the quote
	 */
	public getBodyWithoutQuote() {
		if (this.quote === undefined) {
			this.split();
		}

		return this.bodyWithoutQuote!;
	}

	/**
	 * Get the quote. Returns an empty string if there is none.
	 */
	public getQuote() {
		if (this.quote === undefined) {
			this.split();
		}

		return this.quote!;
	}

	private split() {
		const candidates = [
			...this.findByContainer(),
			...this.findByBlockQuote(),
			...this.findByLines()
		].sort((a, b) => a - b);

		let quoteIndex = candidates.find(index => index > 0 && QuoteStripper.hasContent(this.body.substring(0, index)));

		// leave the white space of the source in the body
		while (quoteIndex !== undefined && quoteIndex < this.body.length - 1 && /\s/.test(this.body[quoteIndex])) {
			quoteIndex++;
		}

		if (quoteIndex !== undefined) {
			this.bodyWithoutQuote = this.body.substring(0, quoteIndex);
			this.quote = this.body.substring(quoteIndex);
		} else {
			this.bodyWithoutQuote = this.body;
			this.quote = "";
		}
	}

	/**
	 * Strips tags, decodes the common entities and collapses white space. Only used for matching, the result is never
	 * put in the DOM.
	 */
	private static toText(html: string) {
		return html
			.replace(tag, "")
			.replace(/&nbsp;|&#160;/gi, " ")
			.replace(/&lt;/gi, "<")
			.replace(/&gt;/gi, ">")
			.replace(/&quot;/gi, '"')
			.replace(/&#0?39;|&apos;/gi, "'")
			.replace(/&amp;/gi, "&")
			.replace(/\s+/g, " ")
			.trim();
	}

	private static hasContent(html: string) {
		return QuoteStripper.toText(html) !== "" || /<img\b/i.test(html);
	}

	/**
	 * Splits the body into lines. Every character of the body is in exactly one line, so the offsets add up.
	 */
	private splitLines() {
		if (!this.lines) {
			const blockTags = "p|div|li|ul|ol|table|tr|dl|h[1-6]|blockquote|pre";

			// In plain text the new lines are the line breaks. In HTML they are source formatting.
			const isHtml = /<br|<\/(p|div|li|table|tr|h[1-6]|blockquote)>/i.test(this.body),
				lineBreak = new RegExp(
					"(?<=<\\/(?:" + blockTags + ")>|<br[^>]*>|<hr[^>]*>" + (isHtml ? "" : "|\\n") + ")" +
					"|(?=<(?:div|p|blockquote|hr|table|pre|ul|ol|h[1-6])\\b)", "i");

			let start = 0;
			this.lines = [];
			for (const html of this.body.split(lineBreak)) {
				if (html === "") {
					continue;
				}
				this.lines.push({start, html, text: QuoteStripper.toText(html)});
				start += html.length;
			}
		}
		return this.lines;
	}

	/**
	 * Index of the line that contains the given offset
	 */
	private lineIndexOf(offset: number) {
		const lines = this.splitLines();
		let i = 0;
		while (i < lines.length - 1 && lines[i + 1].start <= offset) {
			i++;
		}
		return i;
	}

	/**
	 * Moves the start of the quote back to include elements without text right above it, like the <hr> and empty
	 * wrapper elements Outlook puts there.
	 */
	private includeEmptyWrappers(lineIndex: number) {
		const lines = this.splitLines();
		while (lineIndex > 0) {
			const prev = lines[lineIndex - 1];
			if (prev.text !== "" || !/<[a-z]/i.test(prev.html) || /<(br|img)\b/i.test(prev.html) || /^\s*<\//.test(prev.html)) {
				break;
			}
			lineIndex--;
		}
		return lines[lineIndex].start;
	}

	/**
	 * Moves the start of a quote back to the line that introduces it, like "John wrote:"
	 */
	private includeAttribution(offset: number) {
		const lines = this.splitLines();
		let i = this.lineIndexOf(offset);

		const textBefore = QuoteStripper.toText(this.body.substring(lines[i].start, offset));
		if (textBefore === "") {
			// look at the line above, skipping empty lines
			i--;
			while (i >= 0 && lines[i].text === "") {
				i--;
			}
			if (i < 0 || !lines[i].text.endsWith(":")) {
				return offset;
			}
		} else if (!textBefore.endsWith(":")) {
			return offset;
		}

		// "wrote:" may be wrapped to the next line
		if (i > 0 && attributionVerbOnly.test(lines[i].text) && lines[i - 1].text !== "") {
			i--;
		}

		return this.includeEmptyWrappers(i);
	}

	/**
	 * Finds the elements mail clients put around a quote
	 */
	private findByContainer() {
		const indexes: number[] = [],
			openingTag = /<([a-z][\w-]*)\b[^>]*\b(class|id)\s*=[^>]*>/gi,
			attr = /\b(?:class|id)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

		for (const match of this.body.matchAll(openingTag)) {
			for (const value of match[0].matchAll(attr)) {
				const names = (value[1] ?? value[2] ?? value[3]).toLowerCase().split(/\s+/);
				if (names.some(name => QUOTE_CONTAINERS.some(c => name.replace(/^x_/, "").startsWith(c)))) {
					indexes.push(this.includeEmptyWrappers(this.lineIndexOf(match.index!)));

					// only the first one matters
					return indexes;
				}
			}
		}
		return indexes;
	}

	private findByBlockQuote() {
		const index = this.body.search(/<blockquote\b/i);
		return index > -1 ? [this.includeAttribution(index)] : [];
	}

	/**
	 * Finds header blocks, separators, attribution lines and lines starting with ">"
	 */
	private findByLines() {
		const lines = this.splitLines(), indexes: number[] = [];

		for (let i = 0, c = lines.length; i < c; i++) {
			const text = lines[i].text;

			if (text === "") {
				continue;
			}

			// -----Original Message-----
			if ((separator.test(text) && /-{2,}|_{2,}|={2,}/.test(text)) || forwardStart.test(text)) {
				indexes.push(this.includeEmptyWrappers(i));
				continue;
			}

			// > quoted text
			if (QuoteStripper.isQuotedLine(text)) {
				indexes.push(this.includeAttribution(lines[i].start));

				// only the first line of the quoted lines can be the start
				while (i + 1 < c && (lines[i + 1].text === "" || QuoteStripper.isQuotedLine(lines[i + 1].text))) {
					i++;
				}
				continue;
			}

			// On Mon, 2 Dec 2024, John <john@example.com> wrote:
			if (this.isAttribution(i)) {
				indexes.push(this.includeEmptyWrappers(attributionVerbOnly.test(text) ? i - 1 : i));
				continue;
			}

			// From: John <john@example.com>
			// Sent: Monday, 2 December 2024 10:00
			const headerStart = this.findHeaderBlock(i);
			if (headerStart > -1) {
				indexes.push(this.includeEmptyWrappers(headerStart));
				continue;
			}
		}

		return indexes;
	}

	private static isQuotedLine(text: string) {
		return /^>(\s|>|$)/.test(text);
	}

	private isAttribution(i: number) {
		const lines = this.splitLines();
		let text = lines[i].text;

		if (!text.endsWith(":") || text.length > 400) {
			return false;
		}

		if (attributionVerbOnly.test(text)) {
			// wrapped to the next line
			if (i == 0 || lines[i - 1].text === "") {
				return false;
			}
			text = lines[i - 1].text + " " + text;
		}

		if (!attributionVerb.test(text)) {
			return false;
		}

		return (attributionEnd.test(text) || ATTRIBUTION_START.test(text)) && /[0-9@]/.test(text);
	}

	private static headerKey(text: string) {
		const match = text.match(headerLine);
		return match ? match[1].trim().toLowerCase() : undefined;
	}

	/**
	 * Checks if a header block starts at the given line and returns the line where it starts, including a separator
	 * line above it.
	 *
	 * A header block has a "From" line and another known header, or in an unknown language, at least two header lines
	 * of which the first has an e-mail address and one has a year.
	 */
	private findHeaderBlock(i: number) {
		const lines = this.splitLines();

		// only check at the first line of a block
		if (i > 0 && QuoteStripper.headerKey(lines[i - 1].text) !== undefined) {
			return -1;
		}

		let hasFrom = false, hasOther = false, hasYear = false, firstKnown = -1, end = i;
		for (; end < lines.length; end++) {
			const key = QuoteStripper.headerKey(lines[end].text);
			if (key === undefined) {
				break;
			}

			const isFrom = FROM_KEYS.has(key), isOther = HEADER_KEYS.has(key);
			if (isFrom) {
				hasFrom = true;
			} else if (isOther) {
				hasOther = true;
			}
			if ((isFrom || isOther) && firstKnown == -1) {
				firstKnown = end;
			}
			if (year.test(lines[end].text)) {
				hasYear = true;
			}
		}

		let start: number;
		if (hasFrom && hasOther) {
			start = firstKnown;
		} else if (end - i >= 2 && email.test(lines[i].text) && hasYear) {
			start = i;
		} else {
			return -1;
		}

		// Include a separator line like "________________________________" or "---------- Forwarded message ---------"
		let prev = start - 1;
		while (prev >= 0 && lines[prev].text === "") {
			prev--;
		}
		if (prev >= 0 && (separatorLine.test(lines[prev].text) || separator.test(lines[prev].text) || forwardStart.test(lines[prev].text))) {
			start = prev;
		}

		return start;
	}
}
