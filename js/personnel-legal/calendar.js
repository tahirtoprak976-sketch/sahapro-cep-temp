// 2026 religious dates: Diyanet, retrieved 16.11.2026. Fixed holidays: 2429.
// Unknown years must never be treated as ordinary working days.
const calendar2026=Object.freeze({coveredYears:[2026],holidays:Object.freeze({
 '2026-03-19':.5,'2026-03-20':1,'2026-03-21':1,'2026-03-22':1,
 '2026-05-26':.5,'2026-05-27':1,'2026-05-28':1,'2026-05-29':1,'2026-05-30':1
})});
export const calendarSources={religious:'https://vakithesaplama.diyanet.gov.tr/dinigunler.php?yil=2026',law:'https://www.mevzuat.gov.tr/MevzuatMetin/1.5.4857.pdf',verifiedOn:'2026-11-16'};

// 2429 m.2. Religious dates cross-checked against the two institutional
// calendars below. Do not apply a newly verified calendar retroactively.
export const verified2027 = {
  date:'2026-12-13',
  sources:['https://oidb.metu.edu.tr/tr/odtu-ankara-ve-erdemli-kampusleri-2026-2027-akademik-takvim',
           'https://www.etu.edu.tr/tr/akademik-takvim']
};
export const legalCalendar=Object.freeze({
  coveredYears:Object.freeze([2026,2027]),
  holidays:Object.freeze({...calendar2026.holidays,
    '2027-03-08':.5,'2027-03-09':1,'2027-03-10':1,'2027-03-11':1,
    '2027-05-15':.5,'2027-05-16':1,'2027-05-17':1,'2027-05-18':1,'2027-05-19':1
  })
});
export const calendarOn = day => day && day >= verified2027.date ? legalCalendar : calendar2026;
