// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The legal texts in German and English. “{{seller}}” stands for the address block.
 * The texts describe what the app really does. A change to its data flows needs a change here.
 */
export class LegalDocuments {
    /** Date of the last change to the texts. */
    static UPDATED = '2026-12-25'

    /**
     * Returns all documents in the order of the navigation.
     * @returns {Array<{ slug: string, title: { de: string, en: string }, de: string, en: string }>}
     */
    static all() {
        return [LegalDocuments.#imprint(), LegalDocuments.#terms(), LegalDocuments.#refunds(), LegalDocuments.#privacy()]
    }

    /**
     * Returns the legal notice.
     * @returns {{ slug: string, title: { de: string, en: string }, de: string, en: string }}
     */
    static #imprint() {
        return {
            slug: 'impressum',
            title: { de: 'Impressum', en: 'Legal notice' },
            de: `<h2>Anbieter und Kontakt</h2>
{{seller}}
<p>Verantwortlich für die Labeldrucker App ist André Fiedler, handelnd unter Andrés Werkstatt. Die oben genannte Anschrift ist die ladungsfähige Geschäftsanschrift.</p>
<h2>Kostenlose App</h2>
<p>Mit der Labeldrucker App gestalten und drucken Sie Etiketten im Browser. Die Nutzung ist kostenlos und erfordert kein Konto.</p>
<h2>Quelltext und Lizenzen</h2>
<p>Der <a href="https://github.com/SunboX/labelprinter_app" target="_blank" rel="noreferrer">Quelltext der App</a> steht unter der GNU Affero General Public License, Version 3 oder neuer. Für enthaltene Komponenten gelten deren <a href="/third-party-licenses.txt" target="_blank">eigene Lizenzen</a>.</p>
<h2>Marken</h2>
<p>Brother und P-touch sind Marken ihrer jeweiligen Inhaber. Sie werden hier nur genannt, um passende Drucker zu bezeichnen. Die App ist ein Angebot von André Fiedler und kein Produkt des Druckerherstellers.</p>`,
            en: `<h2>Provider and contact</h2>
{{seller}}
<p>Labelprinter App is provided by André Fiedler, trading as Andrés Werkstatt. The address above is the business address for correspondence and legal service.</p>
<h2>Free app</h2>
<p>Labelprinter App lets you design and print labels in your browser. It is free of charge and needs no account.</p>
<h2>Source code and licenses</h2>
<p>The <a href="https://github.com/SunboX/labelprinter_app" target="_blank" rel="noreferrer">source code of the app</a> is available under the GNU Affero General Public License, version 3 or later. Included components are subject to <a href="/third-party-licenses.txt" target="_blank">their own licenses</a>.</p>
<h2>Trademarks</h2>
<p>Brother and P-touch are trademarks of their respective owners. They are mentioned here only to identify suitable printers. The app is provided by André Fiedler and is not a product of the printer manufacturer.</p>`
        }
    }

    /**
     * Returns the terms of use.
     * @returns {{ slug: string, title: { de: string, en: string }, de: string, en: string }}
     */
    static #terms() {
        return {
            slug: 'terms',
            title: { de: 'Allgemeine Geschäftsbedingungen (AGB)', en: 'Terms and conditions' },
            de: `<h2>1. Anbieter und Geltungsbereich</h2>
{{seller}}
<p>Diese Bedingungen gelten für die Nutzung der kostenlosen Labeldrucker App auf labelprinter.app. Verbraucher sind natürliche Personen, die überwiegend außerhalb ihrer gewerblichen oder selbständigen beruflichen Tätigkeit handeln. Individuelle Vereinbarungen und zwingende gesetzliche Vorschriften gehen vor.</p>
<h2>2. Leistungen und technische Voraussetzungen</h2>
<p>Mit der App gestalten Sie Etiketten im Browser und drucken sie auf Ihrem eigenen Etikettendrucker. Ein Konto ist nicht erforderlich. Welche Verbindungen zum Drucker möglich sind, hängt von Browser, Betriebssystem und Druckermodell ab. Wir sagen nicht zu, dass die App mit jedem Gerät funktioniert.</p>
<p>Der KI-Assistent ist eine freiwillige Zusatzfunktion. Er braucht eine Internetverbindung, und die Zahl der Anfragen ist begrenzt.</p>
<h2>3. Kosten</h2>
<p>Die Nutzung ist kostenlos. Es gibt keine kostenpflichtigen Funktionen, kein Abo und keinen Bestellvorgang. Kosten für Internetzugang, Drucker und Etikettenband tragen Sie selbst. Falls später kostenpflichtige Leistungen hinzukommen, zeigen wir Leistung, Gesamtpreis und Vertragsbedingungen vor einer Bestellung gesondert an. Aus der kostenlosen Nutzung entsteht keine Zahlungspflicht.</p>
<h2>4. Etiketten vor der Verwendung prüfen</h2>
<p>Prüfen Sie jedes Etikett, bevor Sie es verwenden. Das gilt besonders für QR-Codes und Barcodes, für Kennzeichnungen mit rechtlicher oder sicherheitsrelevanter Bedeutung und für Vorschläge des KI-Assistenten, die falsch sein können. Vergleichen Sie das eingelegte Band mit den Einstellungen und drucken Sie vor größeren Mengen ein einzelnes Etikett zur Probe.</p>
<h2>5. Eigene Inhalte und zulässige Nutzung</h2>
<p>Sie behalten Ihre Rechte an Ihren Etiketten, Bildern und Daten. Sie müssen berechtigt sein, die verwendeten Inhalte zu nutzen. Nicht erlaubt sind Angriffe auf die App, das Umgehen von Nutzungsgrenzen und automatisierte Massenanfragen an den KI-Assistenten.</p>
<h2>6. Software und Lizenzen</h2>
<p>Der <a href="https://github.com/SunboX/labelprinter_app" target="_blank" rel="noreferrer">Quelltext der App</a> steht unter der GNU Affero General Public License, Version 3 oder neuer. Für enthaltene Komponenten gelten deren <a href="/third-party-licenses.txt" target="_blank">eigene Lizenzen</a>. Diese Bedingungen schränken die Rechte aus diesen Lizenzen nicht ein.</p>
<h2>7. Verfügbarkeit, Datensicherung und Ende der Nutzung</h2>
<p>Wir können die App weiterentwickeln, ändern oder einstellen. Ein Anspruch auf ständige Verfügbarkeit besteht nicht. Wir speichern Ihre Projekte nicht. Sichern Sie Ihre Arbeit daher mit „Speichern“ als Datei. Sie können die Nutzung jederzeit ohne Kündigung beenden. Einzelheiten stehen unter <a href="/refunds.html">Widerruf, Erstattung und Kündigung</a>.</p>
<h2>8. Mängelrechte und Haftung</h2>
<p>Gesetzliche Rechte bei Mängeln digitaler Produkte gelten, soweit sie anwendbar sind. Melden Sie Probleme mit einer Beschreibung an den oben genannten Kontakt. Für Vorsatz, grobe Fahrlässigkeit, Verletzungen von Leben, Körper oder Gesundheit sowie zwingende gesetzliche Haftung haften wir uneingeschränkt. Bei leichter Fahrlässigkeit haften wir nur bei Verletzung einer wesentlichen Vertragspflicht, begrenzt auf den typischen vorhersehbaren Schaden. Gesetzliche Verbraucherrechte werden dadurch nicht verkürzt.</p>
<h2>9. Datenschutz und Schlussbestimmungen</h2>
<p>Die <a href="/privacy.html">Datenschutzerklärung</a> erläutert die Verarbeitung personenbezogener Daten. Es gilt deutsches Recht; zwingender Schutz des gewöhnlichen Aufenthaltsstaats von Verbrauchern bleibt erhalten. Für Verbraucher wird kein ausschließlicher Gerichtsstand vereinbart. Die deutsche und englische Fassung dienen der Information; zwingende Rechte hängen nicht von der gewählten Sprache ab.</p>`,
            en: `<h2>1. Provider and scope</h2>
{{seller}}
<p>These terms apply to the use of the free Labelprinter App at labelprinter.app. Consumers are individuals acting mainly outside their trade or profession. Individual agreements and mandatory law take precedence.</p>
<h2>2. Services and requirements</h2>
<p>The app lets you design labels in your browser and print them on your own label printer. No account is required. The available printer connections depend on your browser, operating system and printer model. We do not promise that the app works with every device.</p>
<p>The AI assistant is an optional feature. It needs an internet connection, and the number of requests is limited.</p>
<h2>3. Costs</h2>
<p>The app is free of charge. There are no paid features, no subscription and no ordering process. You bear the costs of your internet access, printer and label tape. If we add paid services later, we will show the service, total price and terms separately before you order. Using the free app never creates an obligation to pay.</p>
<h2>4. Check labels before use</h2>
<p>Check every label before you use it. This applies especially to QR codes and barcodes, to markings with legal or safety relevance, and to suggestions of the AI assistant, which can be wrong. Compare the inserted tape with the settings and print a single label as a test before printing larger quantities.</p>
<h2>5. Your content and permitted use</h2>
<p>You retain your rights to your labels, images and data. You must be entitled to use the content you add. Attacks on the app, bypassing usage limits and automated mass requests to the AI assistant are not permitted.</p>
<h2>6. Software and licenses</h2>
<p>The <a href="https://github.com/SunboX/labelprinter_app" target="_blank" rel="noreferrer">source code of the app</a> is available under the GNU Affero General Public License, version 3 or later. Included components are subject to <a href="/third-party-licenses.txt" target="_blank">their own licenses</a>. These terms do not restrict the rights granted by these licenses.</p>
<h2>7. Availability, backups and ending use</h2>
<p>We may develop, change or discontinue the app. There is no entitlement to permanent availability. We do not store your projects, so keep your work as a file with “Save”. You may stop using the app at any time without giving notice. See <a href="/refunds.html">withdrawal, refunds and cancellation</a> for details.</p>
<h2>8. Defects and liability</h2>
<p>Statutory remedies for defective digital products apply where applicable. Report problems with a description to the contact above. Liability is unrestricted for intent, gross negligence, injury to life, body or health, and mandatory statutory liability. For slight negligence we are liable only for breach of an essential contractual duty, limited to typical foreseeable loss. Mandatory consumer rights remain unaffected.</p>
<h2>9. Privacy and final provisions</h2>
<p>Our <a href="/privacy.html">privacy policy</a> explains how personal data is processed. German law applies without removing mandatory protection in a consumer’s country of habitual residence. No exclusive court jurisdiction is imposed on consumers. The German and English versions provide information; mandatory rights do not depend on the chosen language.</p>`
        }
    }

    /**
     * Returns the page about withdrawal, refunds and cancellation.
     * @returns {{ slug: string, title: { de: string, en: string }, de: string, en: string }}
     */
    static #refunds() {
        return {
            slug: 'refunds',
            title: { de: 'Widerruf, Erstattung und Kündigung', en: 'Withdrawal, refunds and cancellation' },
            de: `<h2>Die App ist kostenlos</h2>
<p>Für die Labeldrucker App gibt es keine Bestellung, keine Zahlung, kein Abo und kein Konto. Sie müssen deshalb nichts widerrufen oder kündigen, und es gibt keine Zahlungen, die zu erstatten wären.</p>
<h2>Nutzung beenden</h2>
<p>Schließen Sie die Seite. Haben Sie die App installiert, entfernen Sie sie wie andere Web-Apps im Browser oder Betriebssystem. Einstellungen und die Kopie für die Offline-Nutzung löschen Sie über die Website-Daten Ihres Browsers. Berechtigungen für Drucker und lokales Netzwerk entziehen Sie in den Website-Einstellungen. Eine Einwilligung in die Analyse widerrufen Sie in den <a href="/?privacy=analytics">Analyse-Einstellungen</a>.</p>
<h2>Ihnen wurde etwas berechnet?</h2>
<p>Wir verlangen für die App kein Geld. Hat Ihnen jemand die Nutzung von labelprinter.app in Rechnung gestellt, schreiben Sie uns bitte, was passiert ist. Senden Sie keine Passwörter oder vollständigen Kartendaten.</p>
{{seller}}
<h2>Künftige kostenpflichtige Leistungen</h2>
<p>Falls wir später kostenpflichtige Leistungen anbieten, zeigen wir vor der Bestellung die vollständige Widerrufsbelehrung mit Muster-Widerrufsformular sowie die Regeln zu Kündigung und Erstattung an. Verbraucher haben bei solchen Fernabsatzverträgen grundsätzlich ein Widerrufsrecht von 14 Tagen. Gesetzliche Rechte bleiben unberührt.</p>`,
            en: `<h2>The app is free</h2>
<p>Labelprinter App involves no order, payment, subscription or account. There is nothing to withdraw from or cancel, and there are no payments to refund.</p>
<h2>Ending use</h2>
<p>Close the page. If you installed the app, remove it like other web apps in your browser or operating system. Delete settings and the offline copy through the site data of your browser. Withdraw permissions for printers and the local network in the site settings. Withdraw consent to analytics in the <a href="/?privacy=analytics">analytics settings</a>.</p>
<h2>Have you been charged?</h2>
<p>We do not charge for the app. If somebody has billed you for using labelprinter.app, please tell us what happened. Do not send passwords or full card details.</p>
{{seller}}
<h2>Future paid services</h2>
<p>If we offer paid services later, we will show the complete withdrawal instructions with the model withdrawal form and the rules for cancellation and refunds before you order. Consumers generally have a 14-day right of withdrawal for such distance contracts. Statutory rights remain unaffected.</p>`
        }
    }

    /**
     * Returns the privacy policy.
     * @returns {{ slug: string, title: { de: string, en: string }, de: string, en: string }}
     */
    static #privacy() {
        return {
            slug: 'privacy',
            title: { de: 'Datenschutzerklärung', en: 'Privacy policy' },
            de: `<h2>1. Verantwortlicher und Kontakt</h2>
{{seller}}
<p>Diese Erklärung beschreibt die Labeldrucker App auf labelprinter.app. Die Nutzung erfordert weder Konto noch Kauf.</p>
<h2>2. Website, Sicherheit und Kontakt</h2>
<p>Beim Abruf der Website verarbeiten Webserver und Hosting-Dienstleister die technisch erforderlichen Verbindungsdaten, insbesondere IP-Adresse, Zeitpunkt, angefragte Adresse, Status und Browserkennung. Zweck sind Auslieferung, Fehlerbehebung und Schutz vor Missbrauch; Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem sicheren Dienst). Bei Kontakt verarbeiten wir Ihre Nachricht und Kontaktdaten zur Bearbeitung, auf Grundlage von Art. 6 Abs. 1 lit. b DSGVO bei Vertragsfragen, sonst lit. f. Hosting- und gegebenenfalls E-Mail-Dienstleister erhalten die für ihren Auftrag erforderlichen Daten.</p>
<h2>3. Etiketten, Dateien und Drucken</h2>
<p>Etiketten, Bilder und Parameterdateien verarbeitet Ihr Browser auf Ihrem Gerät. Wir speichern keine Projekte. „Speichern“ legt eine Datei auf Ihrem Gerät ab. Ausnahmen sind geteilte Links (Abschnitt 4) und der KI-Assistent (Abschnitt 5).</p>
<p>Druckaufträge sendet Ihr Browser direkt an Ihren Drucker: über USB, Bluetooth oder das lokale Netzwerk an die Adresse, die Sie eingegeben haben. Dabei ist kein Server von uns beteiligt. Der Browser fragt nach Ihrer Erlaubnis, bevor die App auf Drucker oder das lokale Netzwerk zugreift. Die freiwillige Browser-Erweiterung für den PT-E550W speichert die von Ihnen freigegebene Druckeradresse im Browser und liest den Status dieses Druckers. Sie überträgt nichts an uns.</p>
<h2>4. Geteilte Links und externe Inhalte</h2>
<p>Ein geteilter Link enthält das vollständige Projekt in seiner Adresse. Beim Öffnen kann diese Adresse an unseren Webserver übertragen werden. Sie kann auch in Browserverläufen, Nachrichten und technischen Protokollen stehen. Teilen Sie auf diesem Weg keine vertraulichen Angaben. Ein Link kann außerdem auf Projekt- oder Datendateien anderer Server verweisen. Ihr Browser ruft sie beim Öffnen dort ab, und der Betreiber erhält Ihre Verbindungsdaten.</p>
<p>Schriftarten von Google lädt die App nur, wenn Sie einen Google-Fonts-Link hinzufügen oder ein Projekt öffnen, das einen solchen Link enthält. Dann fragt Ihr Browser Server von Google an und überträgt dabei insbesondere Ihre IP-Adresse. Hinzugefügte Schriften lädt er bei späteren Besuchen erneut. Anbieter ist Google Ireland Limited; eine Verarbeitung in den USA ist möglich. Einzelheiten stehen in der <a href="https://policies.google.com/privacy?hl=de" target="_blank" rel="noreferrer">Datenschutzerklärung von Google</a>. Diese Verarbeitung dient der von Ihnen angeforderten Funktion (Art. 6 Abs. 1 lit. b DSGVO). Beim Folgen externer Links gelten die Datenschutzhinweise der Zielanbieter.</p>
<h2>5. KI-Assistent</h2>
<p>Der Assistent ist freiwillig. Er überträgt erst Daten, wenn Sie eine Nachricht absenden. Dann gehen Ihre Nachricht, ein Bild des aktuellen Etiketts, die Inhalte und Einstellungen des Editors sowie angehängte Bilder über unseren Server an OpenAI. Anbieter für Kunden im Europäischen Wirtschaftsraum ist OpenAI Ireland Ltd.; eine Verarbeitung in den USA ist möglich. OpenAI speichert Anfragen und Antworten nach eigenen Angaben standardmäßig mindestens 30 Tage, damit ein Gespräch fortgesetzt werden kann. Protokolle zur Missbrauchserkennung bewahrt OpenAI bis zu 30 Tage auf. Einzelheiten stehen in den <a href="https://developers.openai.com/api/docs/guides/your-data" target="_blank" rel="noreferrer">Angaben von OpenAI zur Datenverarbeitung</a>.</p>
<p>Unser Server speichert den Inhalt der Anfragen nicht. Zum Schutz vor Missbrauch legt er eine temporäre Datei an, deren Name aus einem Hashwert Ihrer IP-Adresse gebildet wird. Sie enthält nur die Zahl der Anfragen und den Beginn des Zeitfensters. Schalten wir zur Fehlersuche ein Diagnoseprotokoll ein, enthält es technische Angaben wie IP-Adresse, Zeitpunkt, Länge und Ergebnis einer Anfrage.</p>
<p>Der Assistent ist ein KI-System, dessen Antworten falsch sein können. Geben Sie keine personenbezogenen oder vertraulichen Daten ein. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (die von Ihnen angeforderte Funktion), für Missbrauchsschutz und Fehlersuche lit. f.</p>
<h2>6. Freiwillige Analyse</h2>
<p>Die Nutzungsanalyse wird erst nach Ihrer ausdrücklichen Einwilligung geladen. Ablehnen beeinträchtigt die App nicht. In den <a href="/?privacy=analytics">Analyse-Einstellungen</a> können Sie die Wahl ändern und eine Einwilligung widerrufen. Ihre Wahl wird lokal als labelprinter-app.analytics-consent.v1 gespeichert, damit wir sie beachten können. Ohne speicherbaren Browser-Speicher gilt eine Zustimmung nur für den geöffneten Tab.</p>
<p>Nach Ihrer Zustimmung lädt der Browser den Tracker von unserem Analyseserver analytics.andrefiedler.de. Er verarbeitet Seitenadresse und Verweisquelle, Aufrufe, Interaktionszahlen, aktive Zeit, Browser-, Geräte- und Sprachinformationen sowie Fehlerdiagnosen. Um wiederkehrende Besuche zu erkennen, wertet er Merkmale von Gerät und Browser aus, darunter Bildschirm, Schriftarten sowie Canvas-, Audio- und WebGL-Signale. Der Server verarbeitet die IP-Adresse und bildet gehashte Kennungen. Solche pseudonymen Daten sind nicht automatisch anonym. Der Tracker setzt keine Cookies. Etikettinhalte übermittelt die App nicht: Öffnen Sie einen geteilten Link, der ein Projekt enthält oder darauf verweist, lädt sie den Tracker gar nicht erst. Fehlermeldungen können dennoch Informationen enthalten.</p>
<p>Zweck ist die Auswertung der Nutzung, um die App zu verbessern. Rechtsgrundlagen sind Art. 6 Abs. 1 lit. a DSGVO und § 25 Abs. 1 TDDDG. Ein Widerruf beendet weitere Übermittlungen; er macht die vorherige Verarbeitung nicht rückwirkend unzulässig.</p>
<h2>7. Speicherung in Ihrem Browser</h2>
<p>Die App speichert auf Ihrem Gerät, was sie für die von Ihnen gewählten Funktionen braucht: Sprache, Zoomstufe, hinzugefügte Google-Fonts-Links, Kennung und gegebenenfalls Seriennummer des zuletzt verwendeten USB-Druckers, Adresse, Modell und Bandbreite des zuletzt verwendeten Netzwerkdruckers, Ihre Wahl zur Analyse sowie eine Kopie der App für die Nutzung ohne Internet. Cookies setzt die App nicht. Diese notwendige Speicherung erfolgt nach § 25 Abs. 2 Nr. 2 TDDDG. Sie können alles über die Website-Daten Ihres Browsers löschen.</p>
<h2>8. Speicherdauer und Übermittlungen</h2>
<p>Wir speichern Daten nur, solange der jeweilige Zweck, gesetzliche Aufbewahrungspflichten oder die Durchsetzung oder Abwehr von Ansprüchen dies erfordern. Kontaktvorgänge werden nach abschließender Bearbeitung gelöscht, sofern kein solcher Grund fortbesteht. Analyse-Rohdaten werden nach Ende des Auswertungszwecks gelöscht oder anonymisiert; ein bloßer IP-Hash ersetzt keine Löschung. Bei Fragen zu einem konkreten Datensatz kontaktieren Sie uns. Wir geben keine Daten für Werbung weiter. Wo beauftragte Anbieter außerhalb des EWR verarbeiten, sind die jeweils erforderlichen Übermittlungsvoraussetzungen, insbesondere Angemessenheitsbeschluss oder geeignete Garantien, einzuhalten.</p>
<h2>9. Ihre Rechte</h2>
<p>Sie können nach den gesetzlichen Voraussetzungen Auskunft, Berichtigung, Löschung, Einschränkung und Datenübertragbarkeit verlangen. Einwilligungen können Sie jederzeit mit Wirkung für die Zukunft widerrufen. Gegen Verarbeitung nach Art. 6 Abs. 1 lit. f DSGVO können Sie aus Gründen Ihrer besonderen Situation Widerspruch einlegen; gegen Direktwerbung jederzeit. Es erfolgt keine ausschließlich automatisierte Entscheidung mit rechtlicher oder ähnlich erheblicher Wirkung. Sie können sich bei einer Datenschutzaufsichtsbehörde beschweren, insbesondere an Ihrem Wohn- oder Arbeitsort oder bei der <a href="https://www.datenschutz.sachsen.de/" target="_blank" rel="noreferrer">Sächsischen Datenschutz- und Transparenzbeauftragten</a>. Für Rechteanfragen genügt eine Nachricht an den oben genannten Kontakt; erforderliche Identitätsprüfungen werden auf das notwendige Maß begrenzt.</p>`,
            en: `<h2>1. Controller and contact</h2>
{{seller}}
<p>This policy covers Labelprinter App at labelprinter.app. Using it requires neither an account nor a purchase.</p>
<h2>2. Website, security and contact</h2>
<p>Web servers and hosting providers process connection data needed to deliver the site, including IP address, time, requested address, status and user agent, for delivery, diagnostics and abuse prevention. The basis is GDPR Article 6(1)(f), our legitimate interest in a secure service. Contact messages and details are processed to handle your request under Article 6(1)(b) for contractual enquiries, otherwise (f). Hosting and, where used, email providers receive data needed for their services.</p>
<h2>3. Labels, files and printing</h2>
<p>Your browser processes labels, images and parameter files on your device. We do not store projects. “Save” puts a file on your device. Shared links (section 4) and the AI assistant (section 5) are exceptions.</p>
<p>Your browser sends print jobs directly to your printer: through USB, Bluetooth, or the local network to the address you entered. None of our servers is involved. The browser asks for your permission before the app accesses printers or the local network. The optional browser extension for the PT-E550W stores the printer address you approved in the browser and reads the status of this printer. It sends nothing to us.</p>
<h2>4. Shared links and external content</h2>
<p>A shared link contains the complete project in its address. Opening it can send this address to our web server. It can also appear in browser histories, messages and technical logs. Do not share confidential information this way. A link can also refer to project or data files on other servers. Your browser requests them when you open the link, and their operator receives your connection data.</p>
<p>The app loads fonts from Google only if you add a Google Fonts link or open a project that contains one. Your browser then contacts Google servers and transmits data including your IP address. It loads added fonts again on later visits. The provider is Google Ireland Limited; processing in the USA is possible. See <a href="https://policies.google.com/privacy?hl=en" target="_blank" rel="noreferrer">Google’s privacy policy</a>. The basis is Article 6(1)(b), providing your requested function. External sites have their own privacy policies.</p>
<h2>5. AI assistant</h2>
<p>The assistant is optional. It transmits data only when you send a message. Your message, an image of the current label, the content and settings of the editor, and attached images then go through our server to OpenAI. The provider for customers in the European Economic Area is OpenAI Ireland Ltd.; processing in the USA is possible. According to OpenAI, requests and responses are stored for at least 30 days by default so that a conversation can continue. OpenAI keeps abuse monitoring logs for up to 30 days. See <a href="https://developers.openai.com/api/docs/guides/your-data" target="_blank" rel="noreferrer">OpenAI’s information on data processing</a>.</p>
<p>Our server does not store the content of requests. To prevent abuse, it creates a temporary file whose name is derived from a hash of your IP address. It contains only the number of requests and the start of the time window. If we enable a diagnostic log to investigate a problem, it contains technical details such as IP address, time, length and result of a request.</p>
<p>The assistant is an AI system whose answers can be wrong. Do not enter personal or confidential data. The basis is Article 6(1)(b), providing your requested function, and (f) for abuse prevention and diagnostics.</p>
<h2>6. Optional analytics</h2>
<p>Analytics loads only after your express consent. Declining does not affect the app. Change your choice or withdraw consent in the <a href="/?privacy=analytics">analytics settings</a>. Your choice is stored locally as labelprinter-app.analytics-consent.v1 so that we can respect it. If browser storage is unavailable, permission lasts only for the open tab.</p>
<p>After consent, the browser loads the tracker from our analytics server analytics.andrefiedler.de. It processes page address and referrer, visits, interaction counts, active time, browser, device and language information, and error diagnostics. To recognize returning visits, it evaluates characteristics of the device and browser, including screen, fonts, and canvas, audio and WebGL signals. The server processes the IP address and derives hashed identifiers. Such pseudonymous data is not automatically anonymous. The tracker sets no cookies. The app does not transmit label content: if you open a shared link that contains or refers to a project, it does not load the tracker at all. Error messages may still contain information.</p>
<p>The purpose is to evaluate usage in order to improve the app, based on GDPR Article 6(1)(a) and TDDDG section 25(1). Withdrawal stops further transmissions without affecting the lawfulness of earlier processing.</p>
<h2>7. Storage in your browser</h2>
<p>The app stores on your device what it needs for the functions you choose: language, zoom level, added Google Fonts links, the identifier and, where available, serial number of the last USB printer, address, model and tape width of the last network printer, your choice about analytics, and a copy of the app for use without internet access. The app sets no cookies. This necessary storage uses TDDDG section 25(2)(2). You can delete everything through the site data of your browser.</p>
<h2>8. Retention and transfers</h2>
<p>Data is retained only while required for its purpose, statutory retention or legal claims. Contact records are deleted after resolution unless another retention ground remains. Raw analytics data is deleted or anonymized when its measurement purpose ends; hashing an IP address does not replace deletion. Contact us about a specific record. We do not pass on data for advertising. Processing by providers outside the EEA must meet applicable transfer requirements, such as an adequacy decision or appropriate safeguards.</p>
<h2>9. Your rights</h2>
<p>Subject to statutory conditions, you may request access, correction, deletion, restriction and data portability. You may withdraw consent at any time for the future. You may object to Article 6(1)(f) processing on grounds relating to your particular situation, and to direct marketing at any time. There is no solely automated decision with legal or similarly significant effects. You may complain to a supervisory authority, including where you live or work or the <a href="https://www.datenschutz.sachsen.de/" target="_blank" rel="noreferrer">Saxon Data Protection and Transparency Commissioner</a>. Contact the controller above for requests; identity checks are limited to what is necessary.</p>`
        }
    }
}
