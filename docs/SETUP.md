# Setting up and looking after the dictionary

## 1. Publish the security rules (do this first)

The rules decide who may read and change what. Without them, the dashboard cannot save, or worse, anyone could edit.

1. Open the [Firebase console](https://console.firebase.google.com/) and choose the project **ezechime-dictionary**.
2. Go to **Firestore Database**, then the **Rules** tab.
3. Replace everything there with the contents of `firestore.rules` from this repository.
4. Choose **Publish**.

## 2. Check sign-in settings

In **Authentication > Sign-in method**, make sure both **Email/Password** and **Anonymous** are enabled. Anonymous sign-in lets visitors send suggestions without an account.

## 3. First time in the new dashboard

1. Sign in at `/admin.html` as the founding administrator.
2. Open **Data and backup** and choose **Import 95 words**. The built-in words move into the database.
3. Choose **Assign numbers**, so words added before this update get reference numbers too.
4. Choose **Download full backup** and keep the file somewhere safe.

## 4. Adding team members

In **Team**, add the person's email and role. They then open `/admin.html`, choose **Invited to the team? Create your account**, and confirm their email from the link they receive.

| Role | Can do |
| --- | --- |
| Administrator | Everything, including team, feature switches, deleting and backups |
| Editor | Add and correct words, review suggestions, record |
| Recorder | Record pronunciations for existing words |
| Reviewer | See suggestions and reject them |

## 5. Recordings

Recordings are uncompressed WAV, 24 kHz, mono, up to 12 seconds, stored in the database next to the words. This works on Firebase's free plan. The free database holds about 1 GB, which is roughly 2,000 to 3,000 word recordings. When longer recordings (stories, songs) are needed, move to Firebase Storage on the pay-as-you-go plan, which still includes a free allowance.

## 6. Backups

Make a full backup at least once a month and keep copies in three places, for example: your computer, a cloud drive, and a memory stick or a partner archive. The backup is plain JSON and can be read by any future software.

## 7. Feature switches

**Future features** lists every planned feature. Built ones have Off, Preview and On. Preview shows the feature only to signed-in team members on the public site. Features marked "Needs two administrators" wait for a second administrator to confirm.
