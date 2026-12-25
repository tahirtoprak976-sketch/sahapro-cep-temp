<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
 xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
 xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
<xsl:output method="html" encoding="UTF-8"/>
<xsl:template match="/">
<html><body style="font-family:Arial;color:#162f45;padding:22px">
<h1 style="color:#b24222">SAHAPRO SOLO / TEST</h1>
<p>SENTETIK BELGE - MALI DEGERI YOKTUR</p>
<h2><xsl:value-of select="/*/cbc:ProfileID"/> - <xsl:value-of select="/*/cbc:ID"/></h2>
<p><xsl:value-of select="/*/cbc:InvoiceTypeCode"/> <xsl:value-of select="/*/cac:BillingReference/cac:InvoiceDocumentReference/cbc:ID"/></p><p>ETTN <xsl:value-of select="/*/cbc:UUID"/></p>
<p>Tarih <xsl:value-of select="/*/cbc:IssueDate"/></p>
<table width="100%" cellpadding="6"><tr bgcolor="#dbe6eb"><th>Hizmet</th><th>Miktar</th><th>Fiyat</th><th>Net</th><th>KDV</th></tr>
<xsl:for-each select="/*/cac:InvoiceLine"><tr><td><xsl:value-of select="cac:Item/cbc:Name"/></td><td><xsl:value-of select="cbc:InvoicedQuantity"/></td><td><xsl:value-of select="cac:Price/cbc:PriceAmount"/></td><td><xsl:value-of select="cbc:LineExtensionAmount"/></td><td><xsl:value-of select="cac:TaxTotal/cbc:TaxAmount"/></td></tr></xsl:for-each></table>
<xsl:if test="/*/cac:WithholdingTaxTotal">
<p>KDV dahil <xsl:value-of select="/*/cac:LegalMonetaryTotal/cbc:TaxInclusiveAmount"/> TRY</p>
<p>Tevkifat <xsl:value-of select="/*/cac:WithholdingTaxTotal/cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:TaxTypeCode"/> (<xsl:value-of select="/*/cac:WithholdingTaxTotal/cac:TaxSubtotal/cbc:Percent div 10"/>/10) <xsl:value-of select="/*/cac:WithholdingTaxTotal/cbc:TaxAmount"/> TRY</p>
</xsl:if>
<h2>Odenecek <xsl:value-of select="/*/cac:LegalMonetaryTotal/cbc:PayableAmount"/> TRY</h2></body></html>
</xsl:template></xsl:stylesheet>
