#!/usr/bin/env python3
"""
Fix bouncing email addresses in reps-data.json.

The core problem: Congressional offices don't publish standardized email addresses.
Auto-generated patterns (senator@lastname.senate.gov, firstname.lastname@mail.house.gov)
bounce for most members.

Solution:
1. Remove all auto-generated emails (they're unreliable)
2. Ensure every legislator has a contactForm URL
3. For House members: construct from their website URL + /contact
4. For Senators: use existing contactForm or construct from website URL
"""

import json

with open('server/reps-data.json', 'r') as f:
    data = json.load(f)

legislators = data['legislators']

# --- Fix legislators ---
for leg in legislators:
    # Clear all auto-generated emails - they bounce
    leg['email'] = ''
    
    # Ensure contactForm is populated
    if not leg.get('contactForm') and leg.get('url'):
        # Standard pattern: website/contact
        leg['contactForm'] = leg['url'].rstrip('/') + '/contact'

# --- Fix governors ---
# Add contact URLs for governors based on standard state governor website patterns
governor_contact_urls = {
    'AL': 'https://governor.alabama.gov/contact/',
    'AK': 'https://gov.alaska.gov/contact/',
    'AZ': 'https://azgovernor.gov/contact-us',
    'AR': 'https://governor.arkansas.gov/contact/',
    'CA': 'https://www.gov.ca.gov/contact/',
    'CO': 'https://www.colorado.gov/governor/contact-us',
    'CT': 'https://portal.ct.gov/office-of-the-governor/contact/contact-governor-lamont',
    'DE': 'https://governor.delaware.gov/contact/',
    'FL': 'https://www.flgov.com/contact-governor/',
    'GA': 'https://gov.georgia.gov/contact-us',
    'HI': 'https://governor.hawaii.gov/contact-us/',
    'ID': 'https://gov.idaho.gov/contact-us/',
    'IL': 'https://gov.illinois.gov/contact.html',
    'IN': 'https://www.in.gov/gov/contact-the-governors-office/',
    'IA': 'https://governor.iowa.gov/contact',
    'KS': 'https://governor.kansas.gov/contact-the-governor/',
    'KY': 'https://governor.ky.gov/contact',
    'LA': 'https://gov.louisiana.gov/contact',
    'ME': 'https://www.maine.gov/governor/contact',
    'MD': 'https://governor.maryland.gov/contact',
    'MA': 'https://www.mass.gov/forms/email-the-governors-office',
    'MI': 'https://www.michigan.gov/whitmer/contact',
    'MN': 'https://mn.gov/governor/contact/',
    'MS': 'https://governorreeves.ms.gov/contact/',
    'MO': 'https://governor.mo.gov/contact-us',
    'MT': 'https://governor.mt.gov/contact',
    'NE': 'https://governor.nebraska.gov/contact-form',
    'NV': 'https://gov.nv.gov/contact/',
    'NH': 'https://www.governor.nh.gov/contact',
    'NJ': 'https://nj.gov/governor/contact/',
    'NM': 'https://www.governor.state.nm.us/contact-the-governor/',
    'NY': 'https://www.governor.ny.gov/content/governor-contact-form',
    'NC': 'https://governor.nc.gov/contact',
    'ND': 'https://www.governor.nd.gov/contact',
    'OH': 'https://governor.ohio.gov/contact',
    'OK': 'https://www.governor.ok.gov/contact',
    'OR': 'https://www.oregon.gov/gov/contact-us',
    'PA': 'https://www.governor.pa.gov/contact/',
    'RI': 'https://governor.ri.gov/contact-us',
    'SC': 'https://governor.sc.gov/contact',
    'SD': 'https://sd.gov/governor/contact.aspx',
    'TN': 'https://www.tn.gov/governor/contact-us.html',
    'TX': 'https://gov.texas.gov/contact',
    'UT': 'https://governor.utah.gov/contact/',
    'VT': 'https://governor.vermont.gov/contact',
    'VA': 'https://www.governor.virginia.gov/contact/',
    'WA': 'https://www.governor.wa.gov/contact/contact-governor',
    'WV': 'https://governor.wv.gov/Pages/Contact.aspx',
    'WI': 'https://evers.wi.gov/Pages/contact.aspx',
    'WY': 'https://governor.wyo.gov/contact-us',
    'DC': 'https://mayor.dc.gov/contact',
}

governors = data['governors']
for state, gov in governors.items():
    if not gov.get('contactUrl'):
        gov['contactUrl'] = governor_contact_urls.get(state, '')
    # Keep existing verified governor emails (like gavin.newsom@gov.ca.gov)
    # but don't generate new ones

with open('server/reps-data.json', 'w') as f:
    json.dump(data, f)

# Print summary
print(f"Updated {len(legislators)} legislators:")
with_cf = sum(1 for l in legislators if l.get('contactForm'))
print(f"  With contactForm: {with_cf}")
without_cf = [l for l in legislators if not l.get('contactForm')]
print(f"  Without contactForm: {len(without_cf)}")
for l in without_cf:
    print(f"    {l['name']} ({l['type']}, {l['state']})")

print(f"\nGovernors with contactUrl: {sum(1 for g in governors.values() if g.get('contactUrl'))}/{len(governors)}")
print(f"Governors with email: {sum(1 for g in governors.values() if g.get('email'))}/{len(governors)}")
