/*
 * Spoken setup prompts in Hindi, Bengali, Tamil, Marathi and English.
 * {name}, {num}, {k} are filled in at runtime.
 */
(function (root) {
  'use strict';

  const LANGS = {
    hi: {
      label: 'हिन्दी', english: 'Hindi', locale: 'hi-IN',
      askName: 'नमस्ते, मैं कवच हूँ। आपका नाम क्या है?',
      askContactName: 'जिसे ख़बर देनी है, उनका नाम बोलिए।',
      askNextContactName: 'अगले व्यक्ति का नाम बोलिए।',
      askContactNumber: '{name} का दस अंकों का मोबाइल नंबर बोलिए।',
      readBack: '{name}, {num}. सही है? हाँ या ना बोलिए।',
      askMore: 'क्या किसी और को जोड़ना है? हाँ या ना।',
      maxContacts: 'पाँच लोग जुड़ गए।',
      contactsForm: "जिन्हें ख़बर देनी है, उनका नाम और मोबाइल नंबर नीचे लिखिए। फिर 'हो गया' दबाइए।",
      contactsAdd: 'एक और व्यक्ति जोड़ें',
      contactsDone: 'हो गया',
      contactsName: 'नाम',
      contactsPhone: '10 अंकों का मोबाइल नंबर',
      numberBad: 'हर नंबर दस अंकों का होना चाहिए।',
      nameMissing: 'हर नंबर के साथ नाम भी लिखिए।',
      needOne: 'कम से कम एक व्यक्ति जोड़िए।',
      askAlert: "अब अपना ख़ुफ़िया वाक्य चुनिए। कोई आम-सा वाक्य, तीन से आठ शब्दों का, जैसे 'मेरे जूते टूट गए हैं'। इसे बोलिए।",
      tooShort: 'वाक्य तीन से आठ शब्दों का होना चाहिए। दूसरा वाक्य बोलिए।',
      alarm: "इसमें 'बचाओ' जैसा शब्द है, जिसे हमलावर समझ जाएगा। कोई आम वाक्य चुनिए।",
      common: 'यह वाक्य बहुत आम है, गलती से चल सकता है। कुछ और चुनिए।',
      askEsc: 'अब दूसरा वाक्य, जो पुलिस और महिला हेल्पलाइन तक बात पहुँचाए। यह पहले वाले से अलग होना चाहिए। बोलिए।',
      escSimilar: 'यह पहले वाक्य से बहुत मिलता है। कोई अलग वाक्य बोलिए।',
      askPin: 'चार अंकों का पिन बोलिए। यह पिन सिर्फ़ अपने भरोसे के लोगों को बताइए। अलर्ट वही बंद कर सकेंगे।',
      pinBad: 'पिन चार अंकों का होना चाहिए। फिर से बोलिए।',
      testIntro: 'अब एक टेस्ट। अपना पहला वाक्य बोलिए। कोई अलर्ट नहीं जाएगा।',
      testOk: 'पहचान लिया। टेस्ट में कोई अलर्ट नहीं भेजा गया।',
      testFail: 'पहचान नहीं पाया। एक बार और बोलिए।',
      armed: 'कवच चालू है। अब यह कुछ नहीं बोलेगा।',
      didntHear: 'सुनाई नहीं दिया। फिर से बोलिए।',
      fallback: 'आप नीचे टैप करके भी जवाब दे सकती हैं।',
      reportIntro: "आप सुरक्षित हैं। जो हुआ, अपने शब्दों में बताइए। ख़त्म होने पर 'बस' बोलिए।",
      reportDone: 'आपकी शिकायत का मसौदा तैयार है। यह डैशबोर्ड पर है।',
      yes: ['हाँ', 'हां', 'हा', 'जी', 'जी हाँ', 'सही', 'ठीक', 'ओके', 'haan', 'han', 'ha', 'haa', 'ji', 'sahi', 'theek', 'yes', 'ok', 'okay'],
      no: ['ना', 'नहीं', 'नही', 'गलत', 'ग़लत', 'na', 'nahi', 'nahin', 'galat', 'no'],
      done: ['बस', 'ख़त्म', 'खत्म', 'bas', 'khatam', 'done'],
      confirmName: 'आपका नाम {name} है। सही है? हाँ या ना बोलिए।',
      confirmPhrase: 'मैंने सुना: {text}। सही है? हाँ या ना बोलिए।',
      confirmPin: 'आपका पिन {pin} है। सही है? हाँ या ना बोलिए।',
      sayAgain: 'ठीक है, फिर से बोलिए।',
      yesLabel: 'हाँ', noLabel: 'ना',
    },
    bn: {
      label: 'বাংলা', english: 'Bengali', locale: 'bn-IN',
      askName: 'নমস্কার, আমি কবচ। আপনার নাম কী?',
      askContactName: 'কাকে খবর দেব, তাঁর নাম বলুন।',
      askNextContactName: 'পরের জনের নাম বলুন।',
      askContactNumber: '{name}-এর দশ সংখ্যার মোবাইল নম্বর বলুন।',
      readBack: '{name}, {num}। ঠিক আছে? হ্যাঁ বা না বলুন।',
      askMore: 'আর কাউকে যোগ করবেন? হ্যাঁ বা না।',
      maxContacts: 'পাঁচজন যোগ হয়ে গেছে।',
      contactsForm: "যাঁদের খবর দিতে হবে, তাঁদের নাম আর মোবাইল নম্বর নিচে লিখুন। তারপর 'হয়ে গেছে' টিপুন।",
      contactsAdd: 'আরও একজন যোগ করুন',
      contactsDone: 'হয়ে গেছে',
      contactsName: 'নাম',
      contactsPhone: '১০ সংখ্যার মোবাইল নম্বর',
      numberBad: 'প্রতিটি নম্বর দশ সংখ্যার হতে হবে।',
      nameMissing: 'প্রতিটি নম্বরের সঙ্গে নামও লিখুন।',
      needOne: 'অন্তত একজনকে যোগ করুন।',
      askAlert: "এবার আপনার গোপন বাক্যটি বেছে নিন। সাধারণ একটা কথা, তিন থেকে আট শব্দের, যেমন 'আমার জুতোটা ছিঁড়ে গেছে'। বলুন।",
      tooShort: 'বাক্যটা তিন থেকে আট শব্দের হতে হবে। অন্য একটা বলুন।',
      alarm: "এতে 'বাঁচাও'-এর মতো শব্দ আছে, যা আক্রমণকারী বুঝে ফেলবে। একটা সাধারণ কথা বেছে নিন।",
      common: 'এই কথাটা খুব চেনা, ভুল করে চালু হয়ে যেতে পারে। অন্য কিছু বলুন।',
      askEsc: 'এবার দ্বিতীয় বাক্য, যেটা পুলিশ আর মহিলা হেল্পলাইনে খবর পাঠাবে। এটা প্রথমটার থেকে আলাদা হতে হবে। বলুন।',
      escSimilar: 'এটা প্রথম বাক্যের খুব কাছাকাছি। আলাদা কিছু বলুন।',
      askPin: 'চার সংখ্যার একটা পিন বলুন। শুধু ভরসার মানুষদের জানাবেন। অ্যালার্ট শুধু তাঁরাই বন্ধ করতে পারবেন।',
      pinBad: 'পিন চার সংখ্যার হতে হবে। আবার বলুন।',
      testIntro: 'এবার একটা পরীক্ষা। প্রথম বাক্যটা বলুন। কোনো অ্যালার্ট যাবে না।',
      testOk: 'চিনতে পেরেছি। পরীক্ষায় কোনো অ্যালার্ট পাঠানো হয়নি।',
      testFail: 'চিনতে পারিনি। আরেকবার বলুন।',
      armed: 'কবচ চালু আছে। এখন থেকে এটা আর কিছু বলবে না।',
      didntHear: 'শুনতে পাইনি। আবার বলুন।',
      fallback: 'নিচে ট্যাপ করেও উত্তর দিতে পারেন।',
      reportIntro: "আপনি এখন নিরাপদ। কী হয়েছিল, নিজের কথায় বলুন। শেষ হলে 'ব্যস' বলুন।",
      reportDone: 'আপনার অভিযোগের খসড়া তৈরি। ড্যাশবোর্ডে দেখা যাচ্ছে।',
      yes: ['হ্যাঁ', 'হাঁ', 'হ্যা', 'ঠিক', 'ঠিক আছে', 'hya', 'ha', 'haan', 'thik', 'yes', 'ok'],
      no: ['না', 'ভুল', 'na', 'no'],
      done: ['ব্যস', 'বাস', 'শেষ', 'bas', 'byas', 'sesh', 'done'],
      confirmName: 'আপনার নাম {name}। ঠিক আছে? হ্যাঁ বা না বলুন।',
      confirmPhrase: 'আমি শুনলাম: {text}। ঠিক আছে? হ্যাঁ বা না বলুন।',
      confirmPin: 'আপনার পিন {pin}। ঠিক আছে? হ্যাঁ বা না বলুন।',
      sayAgain: 'ঠিক আছে, আবার বলুন।',
      yesLabel: 'হ্যাঁ', noLabel: 'না',
    },
    ta: {
      label: 'தமிழ்', english: 'Tamil', locale: 'ta-IN',
      askName: 'வணக்கம், நான் கவச். உங்கள் பெயர் என்ன?',
      askContactName: 'யாருக்குத் தகவல் அனுப்ப வேண்டும்? அவர் பெயரைச் சொல்லுங்கள்.',
      askNextContactName: 'அடுத்தவர் பெயரைச் சொல்லுங்கள்.',
      askContactNumber: '{name} அவர்களின் பத்து இலக்க மொபைல் எண்ணைச் சொல்லுங்கள்.',
      readBack: '{name}, {num}. சரியா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
      askMore: 'இன்னும் யாரையாவது சேர்க்க வேண்டுமா? ஆமாம் அல்லது இல்லை.',
      maxContacts: 'ஐந்து பேர் சேர்க்கப்பட்டனர்.',
      contactsForm: "யாருக்குத் தகவல் அனுப்ப வேண்டுமோ, அவர்களின் பெயரையும் மொபைல் எண்ணையும் கீழே எழுதுங்கள். பிறகு 'முடிந்தது' என்பதைத் தட்டுங்கள்.",
      contactsAdd: 'இன்னொருவரைச் சேர்',
      contactsDone: 'முடிந்தது',
      contactsName: 'பெயர்',
      contactsPhone: '10 இலக்க மொபைல் எண்',
      numberBad: 'ஒவ்வொரு எண்ணும் பத்து இலக்கமாக இருக்க வேண்டும்.',
      nameMissing: 'ஒவ்வொரு எண்ணுடனும் பெயரையும் எழுதுங்கள்.',
      needOne: 'குறைந்தது ஒருவரையாவது சேர்க்கவும்.',
      askAlert: "இப்போது உங்கள் ரகசிய வாக்கியத்தைத் தேர்ந்தெடுங்கள். மூன்று முதல் எட்டு சொற்கள் கொண்ட சாதாரண வாக்கியம், உதாரணமாக 'என் ஷூ பிஞ்சுபோச்சு'. சொல்லுங்கள்.",
      tooShort: 'வாக்கியம் மூன்று முதல் எட்டு சொற்களாக இருக்க வேண்டும். வேறு ஒன்றைச் சொல்லுங்கள்.',
      alarm: "இதில் 'காப்பாத்து' போன்ற சொல் உள்ளது, தாக்குபவருக்குப் புரிந்துவிடும். சாதாரண வாக்கியம் ஒன்றைத் தேர்ந்தெடுங்கள்.",
      common: 'இது மிகவும் பொதுவான வாக்கியம், தவறுதலாக இயங்கலாம். வேறு ஏதாவது சொல்லுங்கள்.',
      askEsc: 'இப்போது இரண்டாவது வாக்கியம். இது காவல்துறைக்கும் பெண்கள் உதவி எண்ணுக்கும் தகவல் தரும். இது முதல் வாக்கியத்திலிருந்து வேறாக இருக்க வேண்டும். சொல்லுங்கள்.',
      escSimilar: 'இது முதல் வாக்கியத்தைப் போலவே உள்ளது. வேறு ஒன்றைச் சொல்லுங்கள்.',
      askPin: 'நான்கு இலக்க பின் எண்ணைச் சொல்லுங்கள். நம்பிக்கையானவர்களிடம் மட்டும் சொல்லுங்கள். அவர்களால் மட்டுமே எச்சரிக்கையை நிறுத்த முடியும்.',
      pinBad: 'பின் நான்கு இலக்கமாக இருக்க வேண்டும். மீண்டும் சொல்லுங்கள்.',
      testIntro: 'இப்போது ஒரு சோதனை. உங்கள் முதல் வாக்கியத்தைச் சொல்லுங்கள். எச்சரிக்கை எதுவும் அனுப்பப்படாது.',
      testOk: 'அடையாளம் கண்டேன். சோதனையில் எச்சரிக்கை எதுவும் அனுப்பப்படவில்லை.',
      testFail: 'அடையாளம் காண முடியவில்லை. மீண்டும் சொல்லுங்கள்.',
      armed: 'கவச் இயக்கத்தில் உள்ளது. இனி இது எதுவும் பேசாது.',
      didntHear: 'கேட்கவில்லை. மீண்டும் சொல்லுங்கள்.',
      fallback: 'கீழே தட்டியும் பதில் சொல்லலாம்.',
      reportIntro: "நீங்கள் இப்போது பாதுகாப்பாக இருக்கிறீர்கள். என்ன நடந்தது என்று உங்கள் வார்த்தைகளில் சொல்லுங்கள். முடிந்ததும் 'போதும்' என்று சொல்லுங்கள்.",
      reportDone: 'உங்கள் புகார் வரைவு தயார். டாஷ்போர்டில் உள்ளது.',
      yes: ['ஆமாம்', 'ஆம்', 'ஆமா', 'சரி', 'aamaam', 'aama', 'sari', 'yes', 'ok'],
      no: ['இல்லை', 'இல்ல', 'வேண்டாம்', 'illai', 'illa', 'no'],
      done: ['போதும்', 'முடிந்தது', 'அவ்வளவுதான்', 'bas', 'podhum', 'pothum', 'done'],
      confirmName: 'உங்கள் பெயர் {name}. சரியா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
      confirmPhrase: 'நான் கேட்டது: {text}. சரியா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
      confirmPin: 'உங்கள் பின் {pin}. சரியா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
      sayAgain: 'சரி, மீண்டும் சொல்லுங்கள்.',
      yesLabel: 'ஆமாம்', noLabel: 'இல்லை',
    },
    mr: {
      label: 'मराठी', english: 'Marathi', locale: 'mr-IN',
      askName: 'नमस्कार, मी कवच. तुमचं नाव काय?',
      askContactName: 'कोणाला कळवायचं, त्यांचं नाव सांगा.',
      askNextContactName: 'पुढच्या व्यक्तीचं नाव सांगा.',
      askContactNumber: '{name} यांचा दहा अंकी मोबाईल नंबर सांगा.',
      readBack: '{name}, {num}. बरोबर आहे का? हो किंवा नाही सांगा.',
      askMore: 'अजून कोणाला जोडायचं आहे का? हो किंवा नाही.',
      maxContacts: 'पाच जण जोडले गेले.',
      contactsForm: "ज्यांना कळवायचं आहे, त्यांचं नाव आणि मोबाईल नंबर खाली लिहा. मग 'झालं' दाबा.",
      contactsAdd: 'आणखी एक व्यक्ती जोडा',
      contactsDone: 'झालं',
      contactsName: 'नाव',
      contactsPhone: '10 अंकी मोबाईल नंबर',
      numberBad: 'प्रत्येक नंबर दहा अंकी असायला हवा.',
      nameMissing: 'प्रत्येक नंबरसोबत नावही लिहा.',
      needOne: 'किमान एक व्यक्ती जोडा.',
      askAlert: "आता तुमचं गुप्त वाक्य निवडा. तीन ते आठ शब्दांचं साधं वाक्य, जसं 'माझे बूट तुटले आहेत'. ते बोला.",
      tooShort: 'वाक्य तीन ते आठ शब्दांचं असायला हवं. दुसरं वाक्य सांगा.',
      alarm: "यात 'वाचवा' सारखा शब्द आहे, हल्लेखोराला कळेल. साधं वाक्य निवडा.",
      common: 'हे वाक्य खूप नेहमीचं आहे, चुकून सुरू होऊ शकतं. दुसरं काहीतरी सांगा.',
      askEsc: 'आता दुसरं वाक्य, जे पोलीस आणि महिला हेल्पलाइनपर्यंत पोहोचवेल. ते पहिल्यापेक्षा वेगळं असावं. बोला.',
      escSimilar: 'हे पहिल्या वाक्यासारखंच आहे. वेगळं वाक्य सांगा.',
      askPin: 'चार अंकी पिन सांगा. फक्त विश्वासातल्या लोकांना सांगा. अलर्ट फक्त तेच बंद करू शकतील.',
      pinBad: 'पिन चार अंकी असायला हवा. पुन्हा सांगा.',
      testIntro: 'आता एक चाचणी. तुमचं पहिलं वाक्य बोला. कोणताही अलर्ट जाणार नाही.',
      testOk: 'ओळखलं. चाचणीत कोणताही अलर्ट पाठवला नाही.',
      testFail: 'ओळखता आलं नाही. पुन्हा एकदा बोला.',
      armed: 'कवच चालू आहे. आता ते काहीही बोलणार नाही.',
      didntHear: 'ऐकू आलं नाही. पुन्हा सांगा.',
      fallback: 'खाली टॅप करूनही उत्तर देऊ शकता.',
      reportIntro: "तुम्ही आता सुरक्षित आहात. काय झालं ते तुमच्या शब्दांत सांगा. संपल्यावर 'बस' म्हणा.",
      reportDone: 'तुमच्या तक्रारीचा मसुदा तयार आहे. तो डॅशबोर्डवर आहे.',
      yes: ['हो', 'होय', 'हां', 'हाँ', 'बरोबर', 'ho', 'hoy', 'haan', 'barobar', 'yes', 'ok'],
      no: ['नाही', 'नको', 'चूक', 'nahi', 'nako', 'no'],
      done: ['बस', 'संपलं', 'झालं', 'bas', 'zala', 'done'],
      confirmName: 'तुमचं नाव {name}. बरोबर आहे का? हो किंवा नाही सांगा.',
      confirmPhrase: 'मी ऐकलं: {text}. बरोबर आहे का? हो किंवा नाही सांगा.',
      confirmPin: 'तुमचा पिन {pin}. बरोबर आहे का? हो किंवा नाही सांगा.',
      sayAgain: 'ठीक आहे, पुन्हा सांगा.',
      yesLabel: 'हो', noLabel: 'नाही',
    },
    en: {
      label: 'English', english: 'English', locale: 'en-IN',
      askName: "Hello, I'm Kavach. What's your name?",
      askContactName: 'Say the name of someone who should be told if you need help.',
      askNextContactName: 'Say the next person\'s name.',
      askContactNumber: "Say {name}'s ten-digit mobile number.",
      readBack: '{name}, {num}. Is that right? Say yes or no.',
      askMore: 'Do you want to add someone else? Yes or no.',
      maxContacts: 'Five people added.',
      contactsForm: 'Type the name and mobile number of each person who should be told, then tap Done.',
      contactsAdd: 'Add another person',
      contactsDone: 'Done',
      contactsName: 'Name',
      contactsPhone: '10-digit mobile number',
      numberBad: 'Each number needs ten digits.',
      nameMissing: 'Add a name for each number.',
      needOne: 'Add at least one person.',
      askAlert: "Now choose your secret sentence. Something ordinary, three to eight words, like 'my shoes are broken'. Say it now.",
      tooShort: 'The sentence needs three to eight words. Please choose another.',
      alarm: "That has a word like 'help' that an attacker would understand. Choose an ordinary sentence.",
      common: 'People say that all the time, so it could go off by mistake. Choose something else.',
      askEsc: 'Now a second sentence, which also flags the police and the women helpline. It must be different from the first. Say it now.',
      escSimilar: "That's too close to your first sentence. Choose a different one.",
      askPin: 'Say a four-digit PIN. Share it only with people you trust: only they can end an alert.',
      pinBad: 'The PIN needs four digits. Please say it again.',
      testIntro: "Now a test. Say your first sentence. No alert will be sent.",
      testOk: 'Recognised. No alert was sent during the test.',
      testFail: "I didn't catch it. Please say it once more.",
      armed: 'Kavach is on. From now on it will stay silent.',
      didntHear: "I didn't hear that. Please say it again.",
      fallback: 'You can also tap your answer below.',
      reportIntro: "You're safe now. Tell me what happened in your own words. Say 'done' when you finish.",
      reportDone: 'Your complaint draft is ready on the dashboard.',
      yes: ['yes', 'yeah', 'yep', 'correct', 'right', 'ok', 'okay', 'haan', 'han'],
      no: ['no', 'nope', 'wrong', 'nahi'],
      done: ['done', 'that is all', "that's all", 'bas'],
      confirmName: 'Your name is {name}. Is that right? Say yes or no.',
      confirmPhrase: 'I heard: {text}. Is that right? Say yes or no.',
      confirmPin: 'Your PIN is {pin}. Is that right? Say yes or no.',
      sayAgain: 'Okay, please say it again.',
      yesLabel: 'Yes', noLabel: 'No',
    },
  };

  // Spoken language names the recogniser may return on the language screen.
  const LANG_NAMES = {
    hi: ['hindi', 'हिंदी', 'हिन्दी', 'हिंदि'],
    bn: ['bengali', 'bangla', 'bangali', 'बांग्ला', 'बंगाली', 'বাংলা'],
    ta: ['tamil', 'तमिल', 'தமிழ்'],
    mr: ['marathi', 'मराठी'],
    en: ['english', 'इंग्लिश', 'अंग्रेज़ी', 'अंग्रेजी'],
  };

  function t(lang, key, vars) {
    const L = LANGS[lang] || LANGS.en;
    let s = L[key] != null ? L[key] : LANGS.en[key];
    if (typeof s !== 'string') return s;
    for (const [k, v] of Object.entries(vars || {})) s = s.split(`{${k}}`).join(v);
    return s;
  }

  function norm(s) {
    return String(s || '').normalize('NFC').toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function hasWord(text, list) {
    const s = ` ${norm(text)} `;
    return list.some((w) => s.includes(` ${norm(w)} `));
  }

  /** 'yes' | 'no' | null */
  function yesNo(lang, text) {
    const L = LANGS[lang] || LANGS.en;
    const no = hasWord(text, L.no) || hasWord(text, LANGS.en.no);
    const yes = hasWord(text, L.yes) || hasWord(text, LANGS.en.yes);
    if (no && !yes) return 'no';
    if (yes && !no) return 'yes';
    return null;
  }

  /** Does the text end with her "done" word? Returns the text without it, or null. */
  function stripDone(lang, text) {
    const L = LANGS[lang] || LANGS.en;
    const s = norm(text);
    for (const w of [...L.done, ...LANGS.en.done]) {
      const nw = norm(w);
      if (s === nw) return '';
      if (s.endsWith(` ${nw}`)) return String(text).trim().slice(0, -(w.length)).trim().replace(/[,\s]+$/, '');
    }
    return null;
  }

  function langFromSpeech(text) {
    const s = norm(text);
    for (const [code, names] of Object.entries(LANG_NAMES)) {
      if (names.some((n) => s.includes(norm(n)))) return code;
    }
    return null;
  }

  const api = { LANGS, t, yesNo, stripDone, langFromSpeech, hasWord };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KavachI18n = api;
})(typeof window !== 'undefined' ? window : globalThis);
