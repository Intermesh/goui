import {expect} from "chai";
import {describe} from "mocha";
import {QuoteStripper} from "../../../script/util/QuoteStripper.js";

/**
 * Checks that the body is split right before `quoteStart`
 */
function expectSplit(html: string, quoteStart: string) {
	const qs = new QuoteStripper(html);
	const index = html.indexOf(quoteStart);
	expect(index, "fixture contains the quote start").to.be.greaterThan(0);
	expect(qs.getBodyWithoutQuote()).to.equal(html.substring(0, index));
	expect(qs.getQuote()).to.equal(html.substring(index));
}

function expectNoSplit(html: string) {
	const qs = new QuoteStripper(html);
	expect(qs.getQuote()).to.equal("");
	expect(qs.getBodyWithoutQuote()).to.equal(html);
}

const reply = '<p>Thanks, that works for me.</p>';

describe("QuoteStripper", () => {

	describe("HTML mail clients", () => {

		it("Splits at an Outlook reply header", () => {
			const quote = '<hr style="display:inline-block;width:98%" tabindex="-1"><div id="divRplyFwdMsg" dir="ltr"><font face="Calibri" style="font-size:11pt" color="#000000"><b>From:</b> John Doe &lt;john@example.com&gt;<br><b>Sent:</b> Monday, 2 December 2024 10:00<br><b>To:</b> Support &lt;support@example.com&gt;<br><b>Subject:</b> Question</font><div>&nbsp;</div></div><div>Old text</div>';
			expectSplit(reply + quote, quote);
		});

		it("Splits at an Outlook desktop header without e-mail addresses", () => {
			const quote = `<div style='border:none;border-top:solid #E1E1E1 1.0pt;padding:3.0pt 0cm 0cm 0cm'><p class=MsoNormal><b><span lang=NL>Van:</span></b><span lang=NL> Merijn Schering <br><b>Verzonden:</b> donderdag 20 november 2014 16:40<br><b>Aan:</b> Someone<br><b>Onderwerp:</b> Subject<o:p></o:p></span></p></div><p class=MsoNormal>Old text</p>`;
			expectSplit(reply + quote, quote);
		});

		it("Splits at a header of separate paragraphs", () => {
			const quote = '<p><b>From:</b> John Doe</p><p><b>Date:</b> 2 December 2024</p><p><b>Subject:</b> Question</p><p>Old text</p>';
			expectSplit(reply + quote, quote);
		});

		it("Splits at an Outlook header in German and French", () => {
			const de = '<div><b>Von:</b> Hans &lt;hans@example.de&gt;<br><b>Gesendet:</b> Montag, 2. Dezember 2024<br><b>An:</b> Support<br><b>Betreff:</b> Frage</div><div>Alter Text</div>';
			expectSplit(reply + de, de);

			const fr = '<div><b>De :</b> Jean<br><b>Envoyé :</b> lundi 2 décembre 2024<br><b>À :</b> Support<br><b>Objet :</b> Question</div><div>Ancien texte</div>';
			expectSplit(reply + fr, fr);
		});

		it("Splits at an Outlook header with full width colons", () => {
			const quote = '<div><b>发件人：</b>张三<br><b>发送时间：</b>2024年12月2日<br><b>主题：</b>问题</div><div>旧文本</div>';
			expectSplit(reply + quote, quote);
		});

		it("Splits at the Gmail quote with its attribution", () => {
			const quote = '<div class="gmail_quote"><div dir="ltr" class="gmail_attr">On Mon, 2 Dec 2024 at 10:00, John Doe &lt;<a href="mailto:john@example.com">john@example.com</a>&gt; wrote:<br></div><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex">Old text</blockquote></div>';
			expectSplit('<div dir="ltr">Thanks, that works for me.</div><br>' + quote, quote);
		});

		it("Splits at the new Gmail quote container", () => {
			const quote = '<div class="gmail_quote gmail_quote_container"><div dir="ltr" class="gmail_attr">Op ma 2 dec 2024 om 10:00 schreef John Doe &lt;john@example.com&gt;:<br></div><blockquote class="gmail_quote">Oude tekst</blockquote></div>';
			expectSplit('<div dir="ltr">Bedankt!</div><br>' + quote, quote);
		});

		it("Takes the attribution of Apple Mail before the blockquote", () => {
			const quote = '<div>On 2 Dec 2024, at 10:00, John Doe &lt;john@example.com&gt; wrote:</div><br class="Apple-interchange-newline"><blockquote type="cite"><div>Old text</div></blockquote>';
			expectSplit('<div>Thanks, that works for me.</div><div><br></div>' + quote, quote);
		});

		it("Splits at the Thunderbird citation prefix", () => {
			const quote = '<div class="moz-cite-prefix">Am 02.12.2024 um 10:00 schrieb Hans:<br></div><blockquote type="cite" cite="mid:123@example.de">Alter Text</blockquote>';
			expectSplit('<p>Danke!</p>' + quote, quote);
		});

		it("Splits at a Yahoo quote", () => {
			const quote = '<div id="yahoo_quoted_1234" class="yahoo_quoted"><div>On Monday, 2 December 2024, 10:00, John Doe wrote:</div><div>Old text</div></div>';
			expectSplit(reply + quote, quote);
		});

		it("Splits at the reference message of the new Outlook", () => {
			const quote = '<div id="mail-editor-reference-message-container"><div>Old text</div></div>';
			expectSplit(reply + quote, quote);
		});

		it("Splits at a blockquote", () => {
			const quote = '<blockquote>Old text</blockquote>';
			expectSplit(reply + quote, quote);
		});
	});

	describe("Separator lines", () => {
		const separators = [
			'-----Original Message-----',
			'-----Oorspronkelijk bericht-----',
			'----- Ursprüngliche Nachricht -----',
			'-------- Forwarded Message --------',
			'---------- Forwarded message ---------',
			'-------- Doorgestuurd bericht --------',
			'Begin forwarded message:'
		];

		for (const separator of separators) {
			it("Splits at " + separator, () => {
				const quote = '<div>' + separator + '</div><div>Old text</div>';
				expectSplit(reply + quote, quote);
			});
		}

		it("Splits at the Outlook underscore line before a header", () => {
			const quote = '________________________________<br>From: John Doe<br>Sent: Monday<br>Subject: Question<br><br>Old text';
			expectSplit('Thanks, that works for me.<br><br>' + quote, quote);
		});
	});

	describe("Attribution lines", () => {
		const lines = [
			'On Mon, 2 Dec 2024 at 10:00, John Doe &lt;john@example.com&gt; wrote:',
			'Op 2 dec. 2024 om 10:00 heeft John Doe &lt;john@example.com&gt; het volgende geschreven:',
			'Op maandag 2 december 2024 schreef John Doe:',
			'Am 02.12.2024 um 10:00 schrieb Hans Müller:',
			'Le lun. 2 déc. 2024 à 10:00, Jean &lt;jean@example.fr&gt; a écrit :',
			'El lun, 2 dic 2024 a las 10:00, Juan escribió:',
			'Il giorno lun 2 dic 2024 alle ore 10:00 Mario ha scritto:',
			'Den 2 dec. 2024 kl. 10:00 skrev Sven:'
		];

		for (const line of lines) {
			it("Splits at " + line, () => {
				const quote = line + '<br>Old text<br>';
				expectSplit('Thanks, that works for me.<br><br>' + quote, quote);
			});
		}

		it("Splits at an attribution over two lines", () => {
			const quote = '<div>On Mon, 2 Dec 2024 at 10:00, John Doe &lt;john@example.com&gt;</div><div>wrote:</div><blockquote>Old text</blockquote>';
			expectSplit(reply + quote, quote);
		});
	});

	describe("Plain text", () => {
		it("Splits at quoted lines with <br>", () => {
			const quote = '&gt; Old text<br>&gt;<br>&gt;&gt; Older text<br>';
			expectSplit('Thanks, that works for me.<br><br>' + quote, quote);
		});

		it("Takes the attribution before quoted lines", () => {
			const quote = 'John Doe wrote:<br>&gt; Old text<br>';
			expectSplit('Thanks, that works for me.<br><br>' + quote, quote);
		});

		it("Splits plain text converted to HTML by GroupOffice", () => {
			// StringUtil::textToHtml() output
			const quote = 'On Mon, 2 Dec 2024, John &lt;j@example.com&gt; wrote:<br />\n&gt; Old text<br />\n&gt; More text';
			expectSplit('Thanks<br />\n<br />\n' + quote, quote);
		});

		it("Splits a long plain text thread quickly", () => {
			const quote = 'John wrote:<br>' + '&gt; Old text<br>'.repeat(5000);
			const start = Date.now();
			expectSplit('Thanks<br><br>' + quote, quote);
			expect(Date.now() - start).to.be.lessThan(500);
		});

		it("Splits at quoted lines with new lines", () => {
			const quote = 'On Mon, 2 Dec 2024 at 10:00, John Doe <john@example.com> wrote:\n&gt; Old text\n&gt; More text\n';
			expectSplit('Thanks, that works for me.\n\n' + quote, quote);
		});

		it("Splits at a plain text header", () => {
			const quote = 'From: John Doe <john@example.com>\nSent: Monday, 2 December 2024 10:00\nTo: support@example.com\nSubject: Question\n\nOld text';
			expectSplit('Thanks, that works for me.\n\n' + quote, quote);
		});

		it("Splits at a plain text header in <pre>", () => {
			const quote = '-----Original Message-----\nFrom: John Doe &lt;john@example.com&gt;\nSent: Monday\n\nOld text</pre>';
			expectSplit('<pre>Thanks, that works for me.\n\n' + quote, quote);
		});
	});

	describe("Header in an unknown language", () => {
		it("Splits at two header lines when one has an e-mail address", () => {
			const quote = '<div>Kimden: John Doe &lt;john@example.com&gt;<br>Tarih: 2 Aralık 2024<br>Konu: Soru</div><div>Eski metin</div>';
			expectSplit(reply + quote, quote);
		});
	});

	describe("No quote", () => {
		it("Keeps a line with an e-mail address", () => {
			expectNoSplit('<p>Hi,</p><p>Note: send it to info@example.com</p><p>Please reply before Friday.</p>');
		});

		it("Keeps a contact line in a signature", () => {
			expectNoSplit('<p>Thanks!</p><p>Kind regards,<br>John Doe<br>E-mail: john@example.com<br>Phone: 012 345 678</p>');
		});

		it("Keeps lines with colons", () => {
			expectNoSplit('<p>Re: your question</p><p>See https://example.com/docs for the details.</p><p>Meeting at 10:30</p><p>Agenda:</p><ul><li>One</li></ul>');
		});

		it("Keeps a line ending with a colon before normal text", () => {
			expectNoSplit('Please check the following:<br>- the server<br>- the client');
		});

		it("Keeps a message that is only a quote", () => {
			expectNoSplit('<blockquote>Old text</blockquote>');
			expectNoSplit('<div><br></div><div class="gmail_quote">On Mon, 2 Dec 2024, John wrote:<blockquote>Old text</blockquote></div>');
		});

		it("Keeps an arrow in the text", () => {
			expectNoSplit('Click Settings &gt; Accounts<br>Then save.');
		});

		it("Keeps plain text", () => {
			expectNoSplit('Just a short message');
			expectNoSplit('');
		});
	});

	describe("Several quotes", () => {
		it("Splits at the first quote", () => {
			const quote = '<div class="gmail_quote">On Mon, 2 Dec 2024, John &lt;john@example.com&gt; wrote:<blockquote>Old text<div><b>From:</b> Jane<br><b>Sent:</b> Sunday<br><b>Subject:</b> Question</div>Older text</blockquote></div>';
			expectSplit(reply + quote, quote);
		});

		it("Uses a later quote when the first one leaves no text", () => {
			const quote = '<div>On Mon, 2 Dec 2024, John wrote:</div><blockquote>Old text</blockquote>';
			const html = '<div>---------- Forwarded message ---------<br>From: Jane &lt;jane@example.com&gt;<br>Date: Mon, 2 Dec 2024<br>Subject: Question<br></div><div>Forwarded text</div>' + quote;
			expectSplit(html, quote);
		});

		it("Doesn't count a body literal as a line break", () => {
			const quote = '<blockquote>Old text</blockquote>';
			expectSplit('<p>Text with |BR| in it</p>' + quote, quote);
		});
	});
});
