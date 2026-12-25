from client import VKN, PERSON, PK, GB
import json, subprocess, io, zipfile
from pathlib import Path
from lxml import etree as ET
from decimal import Decimal

RATES = {
    str(601 + i): n
    for i, n in enumerate(
        [
            4,
            9,
            7,
            5,
            5,
            9,
            9,
            9,
            7,
            9,
            9,
            9,
            9,
            5,
            7,
            5,
            7,
            7,
            7,
            7,
            9,
            9,
            5,
            2,
            3,
            2,
            5,
        ]
    )
}
RATES.update({str(i): 10 for i in range(801, 826)})


def code_for(kind):
    if kind in ("EFT", "EAT"):
        return "624"
    if kind[:2] in ("EF", "EA") and kind[2:] in RATES:
        return kind[2:]
    return None


def example(kind):
    script = Path(__file__).with_name("sample.mjs")
    data = json.loads(subprocess.check_output(["node", script, kind]))
    n = 3 if kind == "EF3" else 2
    expected = dict(
        id="test-" + kind,
        total=n * 1200000 + 540000,
        lines=[
            dict(unit="Sefer", quantity=n, net=n * 1000000, vat=n * 200000),
            dict(unit="Saat", quantity=1.5, net=450000, vat=90000),
        ],
    )
    code = code_for(kind)
    if code:
        cut = 40000 * RATES[code]
        expected.update(
            total=2400000,
            lines=expected["lines"][:1],
            tax=dict(
                code=code,
                rate=str(RATES[code]) + "/10",
                withheld=cut,
                payable=2400000 - cut,
            ),
        )
    expected["workIds"] = [
        expected["id"] + "-" + str(i) for i in range(len(expected["lines"]))
    ]
    if (not code and kind not in ("EF", "EA", "EF3")) or data != expected:
        raise ValueError("Sentetik veri uyuşmuyor")
    return data


ns = {
    k: "urn:oasis:names:specification:ubl:schema:xsd:" + v + "-2"
    for k, v in [
        (None, "Invoice"),
        ("cac", "CommonAggregateComponents"),
        ("cbc", "CommonBasicComponents"),
    ]
}


def add(parent, key, value=None, **attrs):
    el = ET.SubElement(
        parent, "{" + ns["cac" if value is None else "cbc"] + "}" + key, **attrs
    )
    if value is not None:
        el.text = str(value)
    return el


def amount(parent, key, cents):
    add(parent, key, f"{Decimal(cents)/100:.2f}", currencyID="TRY")


def tax(parent, net, vat, percent=20):
    total = add(parent, "TaxTotal")
    amount(total, "TaxAmount", vat)
    sub = add(total, "TaxSubtotal")
    amount(sub, "TaxableAmount", net)
    amount(sub, "TaxAmount", vat)
    add(sub, "Percent", percent)
    scheme = add(add(sub, "TaxCategory"), "TaxScheme")
    add(scheme, "Name", "KDV")
    add(scheme, "TaxTypeCode", "0015")


def withhold(parent, vat, cut, code):
    node = add(parent, "WithholdingTaxTotal")
    amount(node, "TaxAmount", cut)
    sub = add(node, "TaxSubtotal")
    amount(sub, "TaxableAmount", vat)
    amount(sub, "TaxAmount", cut)
    add(sub, "Percent", RATES[code] * 10)
    scheme = add(add(sub, "TaxCategory"), "TaxScheme")
    add(scheme, "Name", "KDV TEVKIFATI " + code)
    add(scheme, "TaxTypeCode", code)


def party(root, role, number):
    p = add(add(root, role), "Party")
    person = number == PERSON
    add(
        add(p, "PartyIdentification"),
        "ID",
        number,
        schemeID="TCKN" if person else "VKN",
    )
    if not person:
        add(add(p, "PartyName"), "Name", "İZİBİZ TEST")
    addr = add(p, "PostalAddress")
    add(addr, "StreetName", "Test Sokak")
    add(addr, "CitySubdivisionName", "Test")
    add(addr, "CityName", "İstanbul")
    add(add(addr, "Country"), "Name", "Türkiye")
    add(add(add(p, "PartyTaxScheme"), "TaxScheme"), "Name", "Test")
    if person:
        who = add(p, "Person")
        add(who, "FirstName", "Deneme")
        add(who, "FamilyName", "Test")


def build(kind, data, uid, no, date, original=None):
    root = ET.Element("{" + ns[None] + "}Invoice", nsmap=ns)
    for k, v in [
        ("UBLVersionID", "2.1"),
        ("CustomizationID", "TR1.2"),
        ("ProfileID", "TEMELFATURA" if not kind.startswith("EA") else "EARSIVFATURA"),
        ("ID", no),
        ("CopyIndicator", "false"),
        ("UUID", uid),
        ("IssueDate", date),
        ("IssueTime", "10:00:00"),
        (
            "InvoiceTypeCode",
            (
                ("TEVKIFATIADE" if data.get("tax") else "IADE")
                if original
                else ("TEVKIFAT" if data.get("tax") else "SATIS")
            ),
        ),
        ("Note", "SAHAPRO SENTETIK TEST - MALI DEGERI YOKTUR"),
        ("DocumentCurrencyCode", "TRY"),
        ("LineCountNumeric", len(data["lines"])),
    ]:
        add(root, k, v)
    if original:
        ref = add(add(root, "BillingReference"), "InvoiceDocumentReference")
        add(ref, "ID", original["no"])
        add(ref, "IssueDate", original["date"])
        add(ref, "DocumentTypeCode", "IADE")
    if kind.startswith("EA"):
        ref = add(root, "AdditionalDocumentReference")
        add(ref, "ID", "1")
        add(ref, "IssueDate", date)
        add(ref, "DocumentTypeCode", "SendingType")
        add(ref, "DocumentType", "KAGIT")
    import base64

    ref = add(root, "AdditionalDocumentReference")
    add(ref, "ID", uid)
    add(ref, "IssueDate", date)
    add(ref, "DocumentType", "XSLT")
    template = Path(__file__).with_name("test.xslt").read_bytes()
    add(
        add(ref, "Attachment"),
        "EmbeddedDocumentBinaryObject",
        base64.b64encode(template).decode(),
        mimeCode="application/xml",
        encodingCode="Base64",
        characterSetCode="UTF-8",
        filename=uid + ".xslt",
    )
    sig = add(root, "Signature")
    add(sig, "ID", VKN, schemeID="VKN_TCKN")
    signer = add(sig, "SignatoryParty")
    add(add(signer, "PartyIdentification"), "ID", VKN, schemeID="VKN")
    addr = add(signer, "PostalAddress")
    add(addr, "CitySubdivisionName", "Test")
    add(addr, "CityName", "İstanbul")
    add(add(addr, "Country"), "Name", "Türkiye")
    add(
        add(add(sig, "DigitalSignatureAttachment"), "ExternalReference"),
        "URI",
        "#Signature_" + no,
    )
    party(root, "AccountingSupplierParty", VKN)
    party(root, "AccountingCustomerParty", VKN if not kind.startswith("EA") else PERSON)
    net = sum(l["net"] for l in data["lines"])
    vat = sum(l["vat"] for l in data["lines"])
    if net + vat != data["total"]:
        raise ValueError("Toplam")
    cut = data.get("tax", {}).get("withheld", 0)
    percent = 20
    if original and cut:
        percent = 20 - 2 * RATES[data["tax"]["code"]]
        vat -= cut
        cut = 0
    tax(root, net, vat, percent)
    if cut:
        withhold(root, vat, cut, data["tax"]["code"])
    money = add(root, "LegalMonetaryTotal")
    for key, v in [
        ("LineExtensionAmount", net),
        ("TaxExclusiveAmount", net),
        ("TaxInclusiveAmount", net + vat),
        ("PayableAmount", net + vat - cut),
    ]:
        amount(money, key, v)
    for i, l in enumerate(data["lines"], 1):
        line = add(root, "InvoiceLine")
        add(line, "ID", i)
        add(
            line,
            "InvoicedQuantity",
            l["quantity"],
            unitCode={"Sefer": "C62", "Saat": "HUR"}[l["unit"]],
        )
        amount(line, "LineExtensionAmount", l["net"])
        tax(line, l["net"], (l["net"] * percent + 50) // 100, percent)
        if cut:
            withhold(
                line,
                l["vat"],
                (l["vat"] * RATES[data["tax"]["code"]] + 5) // 10,
                data["tax"]["code"],
            )
        add(
            add(line, "Item"),
            "Name",
            (
                "TEST " + data["tax"]["code"]
                if cut
                else "TEST "
                + ("Hafriyat seferi" if l["unit"] == "Sefer" else "JCB saat")
            ),
        )
        amount(
            add(line, "Price"),
            "PriceAmount",
            Decimal(l["net"]) / Decimal(str(l["quantity"])),
        )
    return ET.tostring(root, encoding="UTF-8", xml_declaration=True)


def submit(api, kind, uid, xml):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(uid + ".xml", xml)
    content = {"_value_1": buf.getvalue()}
    if not kind.startswith("EA"):
        return api.call(
            1,
            "SendInvoice",
            "Y",
            SENDER=dict(vkn=VKN, alias=GB),
            RECEIVER=dict(vkn=VKN, alias=PK),
            INVOICE=[dict(UUID=uid, CONTENT=content)],
        )
    props = dict(
        EARSIV_FLAG="Y",
        EARSIV_PROPERTIES=dict(
            EARSIV_TYPE="NORMAL",
            EARSIV_EMAIL_FLAG="N",
            EARSIV_SMS_FLAG="N",
            VALIDATION_FLAG="Y",
        ),
        INVOICE_CONTENT=content,
    )
    return api.call(
        2,
        "WriteToArchiveExtended",
        "Y",
        ArchiveInvoiceExtendedContent=dict(INVOICE_PROPERTIES=[props]),
    )
