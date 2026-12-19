'use strict';
// The website's legal pages: company information (the Electronic Communications and Transactions Act, section 43),
// the terms and conditions and the privacy policy (POPIA). The standard privacy policy below is filled with the
// company's details; a site admin can replace it under Settings → Website → Legal & company.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Legal = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  function privacy(c) {
    const co = c.company || 'the company', mail = c.email || 'our email address';
    return [
      `${co} ("we") respects your privacy and processes personal information under the Protection of Personal Information Act, 2013 (POPIA). This policy explains what we collect, why, and your rights.`,
      '',
      '1. What we collect',
      '- Account details: name, email address, profile picture (when you sign in with Google), password (stored scrambled) and phone number.',
      '- Booking, quote and invoice details: contact people, addresses, VAT and registration numbers, event details and messages.',
      '- Release forms: your name, contact details, signature and choices, and for a child, the child\'s name and the parent or guardian who signed.',
      '- Recordings: video and photographs made at productions we film, and live streams.',
      '- Use of the website: which streams and videos are watched (counted without names), and technical data such as IP addresses kept for security. We do not use advertising trackers and do not record your screen, clicks or typing (no session replay).',
      '- Your age group: when you make an account you say whether you are 18 or older, or 13 to 17 with a parent or guardian who agrees (we then keep their email address and send them a notice). We do not take accounts for children under 13. Only people 18 or older can buy on the website.',
      '- Payments are handled by PayFast; we do not see or keep card details.',
      '',
      '2. Why we use it',
      '- To provide our services: bookings, quotes, invoices, contracts, productions, streams and payments.',
      '- To contact you about your bookings, account and our services. Marketing email is only sent where allowed. Every email has an unsubscribe link, and you can switch emails off under My account.',
      '- To meet legal and tax obligations, and to keep the website secure.',
      '',
      '3. Sharing',
      '- We do not sell personal information. We share it only with service providers who help us run the service (such as email, hosting, Google sign-in, WhatsApp and PayFast), with your client or production team where that is part of the service, or where the law requires it.',
      '- The website\'s fonts, scripts and pictures come from our own server. Your browser only contacts Google when you sign in with Google, and YouTube on pages that show a YouTube video.',
      '',
      '4. Recordings and children',
      '- People who can be identified in raw footage are only used beyond the final production when they (or, for a child, a parent or legal guardian) signed a release form allowing it.',
      '- We process children\'s personal information only with the consent of a parent or legal guardian, or where the law allows it.',
      '',
      '5. How long we keep it',
      '- Only as long as needed for the purposes above or as the law requires (for example, invoices for five years for tax).',
      '',
      '6. Your rights',
      '- You may ask what personal information we hold about you, ask us to correct or delete it, object to its use, and withdraw consent (withdrawal does not undo use that already happened).',
      `- Contact us at ${mail}. If you are not satisfied, you may complain to the Information Regulator (inforegulator.org.za).`,
      '',
      '7. Security',
      '- We use reasonable technical and organisational measures to protect personal information, including encrypted connections and access limited to the people who need it.',
    ].join('\n');
  }
  // copyright and take-down notices (1.45.0): how to tell us about something on the website that infringes your
  // copyright (ECTA section 77 in South Africa; the US DMCA notice asks for the same things)
  function copyright(c) {
    const co = c.company || 'the company', mail = c.email || 'our email address';
    return [
      `${co} respects copyright and expects the people who use this website to do the same. Videos, pictures, files and comments that people put on the website (for example in shared folders, channels and video libraries) are their responsibility.`,
      '',
      '1. Telling us about an infringement',
      `- Send a take-down notice to ${mail}${c.address ? ' or to our physical address: ' + String(c.address).replace(/\s*\n\s*/g, ', ') : ''}. Please include:`,
      '- your full name, address, phone number and email address;',
      '- the work you say is infringed (what it is, and a link or copy if you can);',
      '- the material on this website you want removed, and where it is (the page address);',
      '- a statement that you believe in good faith that the use is not allowed by you, your agent or the law;',
      '- a statement that the information in the notice is accurate and that you own the right, or may act for the owner;',
      '- your signature (a typed full name is fine in an email).',
      '',
      '2. What we do',
      '- We look at every notice quickly. When it is complete, we remove the material or block access to it and tell the person who put it on the website.',
      '- That person may answer with a counter-notice (their details, the material, and why they believe it was removed by mistake). We pass it to you and may put the material back unless you tell us you are taking legal action.',
      '- Accounts of people who infringe again and again are closed.',
      '',
      '3. False notices',
      '- Under the Electronic Communications and Transactions Act, 2002 (section 77) a person who knowingly makes a false statement in a take-down notice can be held liable for the damage it causes.',
      ...(c.copyrightAgent ? ['', '4. Our agent for notices', '- ' + c.copyrightAgent] : []),
    ].join('\n');
  }
  return { privacy, copyright };
});
