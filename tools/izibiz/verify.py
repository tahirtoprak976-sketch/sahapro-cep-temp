from bill import ET, ns, io, zipfile
from decimal import Decimal


def status(api, kind, uid, no):
    if kind != "EA":
        s = api.call(1, "GetInvoiceStatus", INVOICE=dict(UUID=uid))["INVOICE_STATUS"]
        number = s["ID"]
    else:
        rows = api.call(2, "GetEArchiveInvoiceStatus", UUID=[uid])["INVOICE"]
        if len(rows) != 1:
            raise ValueError("Arşiv sonucu")
        s = rows[0]["HEADER"]
        number = s["INVOICE_ID"]
    if number != no or s["UUID"].lower() != uid or not s["STATUS"]:
        raise ValueError("ETTN veya numara")
    return s["STATUS"]


def download(api, kind, uid, fmt):
    if kind != "EA":
        rows = api.call(
            1,
            "GetInvoiceWithType",
            INVOICE_SEARCH_KEY=dict(
                UUID=uid, DIRECTION="OUT", TYPE=fmt, READ_INCLUDED=True
            ),
            HEADER_ONLY="N",
        )["INVOICE"]
        if len(rows) != 1 or rows[0]["UUID"].lower() != uid:
            raise ValueError("ETTN")
        binary = rows[0]["CONTENT"]
        if rows[0]["HEADER"]["STATUS"] != "SEND - SUCCEED":
            raise ValueError("Gönderim tamamlanmadı")
    elif fmt == "PDF":
        rows = api.call(
            2,
            "GetEArchiveInvoiceList",
            UUID=uid,
            LIMIT=1,
            HEADER_ONLY="N",
            CONTENT_TYPE="PDF",
            READ_INCLUDED="Y",
        )["INVOICE"]
        if len(rows) != 1 or rows[0]["HEADER"]["UUID"].lower() != uid:
            raise ValueError("Arşiv ETTN")
        binary = rows[0]["CONTENT"]
    else:
        rows = api.call(
            2, "ReadFromArchive", INVOICEID=uid, PORTAL_DIRECTION="OUT", PROFILE=fmt
        )["INVOICE"]
        if len(rows) != 1:
            raise ValueError("Arşiv sonucu")
        binary = rows[0]
    raw = binary["_value_1"]
    if raw.startswith(b"PK"):
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            if len(z.infolist()) != 1 or z.infolist()[0].file_size > 8000000:
                raise ValueError("ZIP")
            raw = z.read(z.infolist()[0])
    return raw


def verify_xml(raw, uid, no, kind):
    root = ET.fromstring(raw, ET.XMLParser(resolve_entities=False, no_network=True))

    def value(path):
        return root.findtext(path, namespaces=ns)

    if (
        root.tag != "{" + ns[None] + "}Invoice"
        or value("cbc:UUID").lower() != uid
        or value("cbc:ID") != no
        or value("cbc:ProfileID") != ("TEMELFATURA" if kind != "EA" else "EARSIVFATURA")
        or value("cbc:DocumentCurrencyCode") != "TRY"
        or Decimal(value("cac:LegalMonetaryTotal/cbc:PayableAmount"))
        != (41400 if kind == "EF3" else 29400)
        or Decimal(value("cac:TaxTotal/cbc:TaxAmount"))
        != (6900 if kind == "EF3" else 4900)
    ):
        raise ValueError("XML eşleşmedi")

    lines = root.findall("cac:InvoiceLine", ns)
    if len(lines) != 2:
        raise ValueError("Kalem sayısı")
    for line, q, price in zip(lines, [3 if kind == "EF3" else 2, 1.5], [10000, 3000]):
        for key, expected in [
            ("cbc:InvoicedQuantity", q),
            ("cac:Price/cbc:PriceAmount", price),
            ("cbc:LineExtensionAmount", q * price),
            ("cac:TaxTotal/cbc:TaxAmount", q * price / 5),
        ]:
            if Decimal(line.findtext(key, namespaces=ns)) != Decimal(str(expected)):
                raise ValueError("Kalem uyuşmazlığı")


def verify_pdf(raw, uid, no, kind="EF"):
    import pymupdf

    if not raw.startswith(b"%PDF-"):
        raise ValueError("PDF biçimi")
    with pymupdf.open(stream=raw, filetype="pdf") as doc:
        text = " ".join(page.get_text() for page in doc)
        if not all(
            x in text
            for x in [
                uid,
                no,
                ("41400.00" if kind == "EF3" else "29400.00"),
                "TEST",
                "Hafriyat",
                "JCB",
            ]
        ):
            raise ValueError("PDF eşleşmedi")
