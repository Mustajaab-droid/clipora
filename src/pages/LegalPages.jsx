import React from "react";

// Served at the real addresses /privacy and /terms (no "#"), so Google's consent screen can link to them.
const UPDATED = "19 December 2026";

function LegalPage({ title, intro, children }) {
  return (
    <main id="main-content" className="container page-wrap">
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">Last updated: {UPDATED}</p>
        </div>
      </div>
      <article className="legal-doc">
        <p className="legal-intro">{intro}</p>
        {children}
      </article>
    </main>
  );
}

const ContactLink = () => <a href="/contact">Contact page</a>;

export function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={<>
        Clipora is a university project made by Muhammad Mustajaab Ul Haq and Muhammad Zain Saeed at COMSATS University
        Islamabad. It turns a topic or script into a narrated short video. This page explains, in plain words, what
        information Clipora uses, where it goes and how you can have it deleted.
      </>}
    >
      <h2>What we collect</h2>
      <ul>
        <li><strong>Your account:</strong> your name, your email address and your password. We store only a scrambled
          (bcrypt-hashed) version of the password, never the password itself.</li>
        <li><strong>Google sign-in, if you use it:</strong> Google tells us your name, email address, that the email is
          verified, a Google account ID and the web address of your profile picture. We store that address (not the
          picture itself) only to show your picture as your avatar in Clipora; Google serves the image. We do not
          receive your Google password, contacts or any other Google data.</li>
        <li><strong>Your projects:</strong> titles, topics, scripts, scene settings and the files made for them:
          generated images, voiceovers, your own voice recordings if you upload one, and rendered videos.</li>
        <li><strong>Messages to us:</strong> what you send through the contact form (name, email, subject, message) and
          through the live chat. If you are logged in, the chat also receives your name and email so we know who is
          writing.</li>
        <li><strong>In your browser:</strong> we keep your login token, your light/dark choice and a copy of your projects
          in your browser’s local storage so the app works smoothly. Your Clipora Assistant conversation is kept only in
          this browser tab (session storage) and is gone when you close the tab. Google’s sign-in button and the chat
          widget may set their own cookies.</li>
      </ul>

      <h2>Why we use it</h2>
      <p>
        Only to run Clipora: to log you in, keep your projects, generate and render your videos, send account emails
        (email verification and password reset) and answer your questions. We do not use your data for advertising,
        we do not build profiles of you and <strong>we never sell your data</strong>.
      </p>

      <h2>Where it is stored and processed</h2>
      <p>Clipora runs on free tiers of these services. Each one only gets what it needs for its job:</p>
      <ul>
        <li><strong>MongoDB Atlas</strong>: database for accounts and projects.</li>
        <li><strong>Cloudinary</strong>: storage for images, voiceovers, recordings and videos.</li>
        <li><strong>Render</strong>: runs our server. <strong>Vercel</strong>: serves the website.</li>
        <li><strong>Groq</strong> and <strong>Google Gemini</strong>: receive your topic or script to write the scenes.
          Google Gemini also answers the Clipora Assistant (see below).</li>
        <li><strong>Cloudflare Workers AI</strong> (and, as backups, Pollinations and Hugging Face): receive image
          descriptions to draw the scenes.</li>
        <li><strong>Microsoft Edge voices</strong>: receive the narration text to create the voiceover.</li>
        <li><strong>Brevo</strong>: sends our emails and contact-form messages.</li>
        <li><strong>Chatwoot</strong>: runs the live chat.</li>
        <li><strong>Google</strong>: handles “Sign in with Google”.</li>
      </ul>
      <p>
        These services may process data outside Pakistan. Their own privacy policies also apply. Please don’t put
        sensitive personal information in your scripts, since the text is sent to the AI services above.
      </p>

      <h2>The Clipora Assistant (AI chat)</h2>
      <p>
        The chat bubble in the corner of the website is an AI assistant. When you send it a message, your message, the
        last few messages of the conversation and the address of the page you are on are sent to{" "}
        <strong>Google Gemini</strong> to write the answer. <strong>Clipora does not store these conversations</strong> on
        its server; they stay only in your browser tab. Because Clipora uses Gemini’s free tier, Google may keep and use
        what is sent under its{" "}
        <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">Gemini API terms</a>,
        for example to improve its products (people at Google may read it).{" "}
        <strong>Please don’t share personal or sensitive information in the chat</strong>, such as passwords, phone
        numbers, addresses or payment details. To reach a person instead, use “Talk to a human” or the <ContactLink />.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your account and projects until you delete them or ask us to delete your account. Deleting a project
        in the app also deletes its stored images, voiceovers, recordings and video. Contact-form emails and chat
        conversations are kept only as long as we need them to help you. Because this is a student project, the
        service may be shut down after the course; if that happens, the stored data will be deleted.
      </p>

      <h2>Deleting your account or data</h2>
      <p>
        You can delete any project yourself from the Projects page. To delete your whole account, open Account
        settings (in the account menu) and choose “Delete account”: this immediately and permanently deletes the
        account, all of its projects and their stored images, voiceovers, recordings and videos. To get a copy of your
        data, or if you can’t sign in, write to us through the <ContactLink /> from the email address of your
        account, and we will help within 30 days.
      </p>

      <h2>Security</h2>
      <p>
        Connections use HTTPS, passwords are hashed and each user can only open their own projects. No online service
        is perfectly secure, so please use a password you don’t use anywhere else.
      </p>

      <h2>Children</h2>
      <p>Clipora is not meant for children under 13, and we do not knowingly collect their data.</p>

      <h2>Changes and contact</h2>
      <p>
        If this policy changes, we will update this page and the date above. Questions? Use the <ContactLink /> or
        the chat. See also our <a href="/terms">Terms of Service</a>.
      </p>
    </LegalPage>
  );
}

export function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={<>
        Clipora is a free university project made by Muhammad Mustajaab Ul Haq and Muhammad Zain Saeed at COMSATS
        University Islamabad. By creating an account or using Clipora, you agree to these terms.
      </>}
    >
      <h2>An educational project, provided as-is</h2>
      <p>
        Clipora is made for learning and demonstration. It is provided “as is”, without any warranty. It may be slow,
        go offline (our free server sleeps when unused), change or stop at any time, and we can’t promise your files
        will always be available. Keep your own copy of anything important, such as your exported videos.
      </p>

      <h2>Your account</h2>
      <p>
        Give a real email address and keep your password private. You are responsible for what happens in your
        account. Tell us through the <ContactLink /> if you think someone else has used it.
      </p>

      <h2>Your content</h2>
      <p>
        You own your scripts, recordings and the videos you make. You give us permission to store and process them
        only so Clipora can work for you (for example sending your script to the AI services and storing your
        files), as described in our <a href="/privacy">Privacy Policy</a>. Only upload material you have the right
        to use.
      </p>

      <h2>Acceptable use</h2>
      <p>Please don’t use Clipora to:</p>
      <ul>
        <li>make content that is illegal, hateful, harassing, sexually explicit or violent, or that targets real people;</li>
        <li>impersonate others, spread false information on purpose, or infringe copyright or other rights;</li>
        <li>send spam, attack or overload the service, get around its limits or access other users’ data.</li>
      </ul>
      <p>The AI services we use also have their own usage rules, and they apply to what you create.</p>

      <h2>AI output can be wrong</h2>
      <p>
        Scripts, images and voices are made by AI. They can contain mistakes, strange images or content you didn’t
        expect. Check everything before you publish it. You are responsible for how you use your videos.
      </p>

      <h2>Removing accounts</h2>
      <p>
        We may remove content or suspend or delete accounts that break these terms or abuse the service. You can stop
        using Clipora at any time and ask us to delete your account through the <ContactLink />.
      </p>

      <h2>Liability</h2>
      <p>
        Clipora is a student project, not an official service of COMSATS University Islamabad. As far as the law
        allows, the project team is not liable for any loss caused by using Clipora, including lost files or
        problems with generated content.
      </p>

      <h2>Changes and contact</h2>
      <p>
        We may update these terms; the date above shows the latest version. Questions? Use the <ContactLink /> or the
        chat.
      </p>
    </LegalPage>
  );
}
