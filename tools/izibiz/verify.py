from bill import code_for, RATES
from bill import ET, ns, io, zipfile
from decimal import Decimal


def status(api, kind, uid, no):
    if not kind.startswith("EA"):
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
    if not kind.startswith("EA"):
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


def verify_xml(raw, uid, no, kind, original=None):
    root = ET.fromstring(raw, ET.XMLParser(resolve_entities=False, no_network=True))

    code = code_for(kind)
    freight = bool(code)
    cut = RATES.get(code, 0) * 400

    def value(path):
        return root.findtext(path, namespaces=ns)

    if (
        root.tag != "{" + ns[None] + "}Invoice"
        or value("cbc:UUID").lower() != uid
        or value("cbc:ID") != no
        or value("cbc:ProfileID")
        != ("TEMELFATURA" if not kind.startswith("EA") else "EARSIVFATURA")
        or value("cbc:DocumentCurrencyCode") != "TRY"
        or Decimal(value("cac:LegalMonetaryTotal/cbc:PayableAmount"))
        != (24000 - cut if freight else 41400 if kind == "EF3" else 29400)
        or Decimal(value("cac:TaxTotal/cbc:TaxAmount"))
        != (
            4000 - (cut if original else 0)
            if freight
            else 6900 if kind == "EF3" else 4900
        )
    ):
        raise ValueError("XML eşleşmedi")

    refs = root.findall("cac:BillingReference/cac:InvoiceDocumentReference", ns)
    if len(refs) != int(bool(original)):
        raise ValueError("Referans sayısı")
    if original:
        for tag, expected in [
            ("ID", original["no"]),
            ("IssueDate", original["date"]),
            ("DocumentTypeCode", "IADE"),
        ]:
            if refs[0].findtext("cbc:" + tag, namespaces=ns) != expected:
                raise ValueError("İade kaynağı")
    lines = root.findall("cac:InvoiceLine", ns)
    if value("cbc:InvoiceTypeCode") != (
        ("TEVKIFATIADE" if freight else "IADE")
        if original
        else ("TEVKIFAT" if freight else "SATIS")
    ):
        raise ValueError("Belge türü")
    if Decimal(value("cac:LegalMonetaryTotal/cbc:TaxInclusiveAmount")) != (
        24000 - (cut if original else 0)
        if freight
        else 41400 if kind == "EF3" else 29400
    ):
        raise ValueError("Brüt tutar")
    for parent in [root, *lines]:
        taxes = parent.findall("cac:WithholdingTaxTotal", ns)
        if len(taxes) != int(freight and not original):
            raise ValueError("Tevkifat adedi")
        for tax in taxes:
            if (
                len(tax.findall("cac:TaxSubtotal", ns)) != 1
                or tax.findtext(
                    "cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:TaxTypeCode",
                    namespaces=ns,
                )
                != code
            ):
                raise ValueError("Tevkifat kodu")
            for key, expected in [
                ("cbc:TaxAmount", cut),
                ("cac:TaxSubtotal/cbc:TaxableAmount", 4000),
                ("cac:TaxSubtotal/cbc:TaxAmount", cut),
                ("cac:TaxSubtotal/cbc:Percent", RATES[code] * 10),
            ]:
                if Decimal(tax.findtext(key, namespaces=ns)) != expected:
                    raise ValueError("Tevkifat tutarı")
    if len(lines) != (1 if freight else 2):
        raise ValueError("Kalem sayısı")
    for line, q, price in zip(lines, [3 if kind == "EF3" else 2, 1.5], [10000, 3000]):
        for key, expected in [
            ("cbc:InvoicedQuantity", q),
            ("cac:Price/cbc:PriceAmount", price),
            ("cbc:LineExtensionAmount", q * price),
            ("cac:TaxTotal/cbc:TaxAmount", q * price / 5 - (cut if original else 0)),
        ]:
            if Decimal(line.findtext(key, namespaces=ns)) != Decimal(str(expected)):
                raise ValueError("Kalem uyuşmazlığı")


def verify_pdf(raw, uid, no, kind="EF", original=None):
    import pymupdf

    if not raw.startswith(b"%PDF-"):
        raise ValueError("PDF biçimi")
    with pymupdf.open(stream=raw, filetype="pdf") as doc:
        text = " ".join(page.get_text() for page in doc)
        code = code_for(kind)
        if original:
            if not all(
                x in text
                for x in [
                    uid,
                    no,
                    original["no"],
                    "TEVKIFATIADE" if code else "IADE",
                    f"{24000-RATES[code]*400}.00" if code else "29400.00",
                ]
            ):
                raise ValueError("İade PDF")
            return
        if code:
            cut = RATES[code] * 400
            if not all(
                x in text
                for x in [
                    uid,
                    no,
                    "TEST",
                    "Tevkifat " + code,
                    str(RATES[code]) + "/10",
                    f"{cut}.00",
                    f"{24000-cut}.00",
                    "24000.00",
                ]
            ):
                raise ValueError("Tevkifat PDF")
            return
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
