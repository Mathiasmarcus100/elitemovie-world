import React from 'react';
import { Link } from 'react-router-dom';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-[#010318] p-8 text-gray-500 text-sm mt-auto border-t border-gray-900 print:hidden">
      <div className="w-[95%] lg:w-[85%] mx-auto grid sm:grid-cols-2 md:grid-cols-4 gap-6 gap-y-8">
        
        {/* Copyright info */}
        <div>
          <Link to="/" className="text-xl font-black text-white block mb-3">
            ELITE<span className="text-green-500">WATCH</span>
          </Link>
          <p className="text-xs text-gray-400 leading-relaxed mb-4">
            Katandika Butandisi - Twolekede Ekyatuleese ...| Ekiseera Kyoona Woona Wooli.
          </p>
          <p className="text-xs">
            {new Date().getFullYear()} &copy; All Rights Reserved.
          </p>
        </div>

        {/* FAQ & Policy articles */}
        <article>
          <p className="text-white font-bold pb-4">FAQ</p>
          <ul className="flex flex-col gap-y-3 text-xs">
            <li className="flex gap-x-1.5 items-center">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-3">
                <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
              </svg>
              <Link to="/categories" className="hover:text-green-400">About Translations</Link>
            </li>
            <li className="flex gap-x-1.5 items-center">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-3">
                <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
              </svg>
              <span className="hover:text-green-400 cursor-pointer">DMCA Notice</span>
            </li>
            <li className="flex gap-x-1.5 items-center">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-3">
                <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
              </svg>
              <span className="hover:text-green-400 cursor-pointer">Privacy Policy</span>
            </li>
            <li className="flex gap-x-1.5 items-center">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="size-3">
                <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
              </svg>
              <span className="hover:text-green-400 cursor-pointer">Terms &amp; Conditions</span>
            </li>
          </ul>
        </article>

        {/* Contacts */}
        <article>
          <p className="text-white font-bold pb-4">CONTACTS</p>
          <ul className="flex flex-col gap-y-3 text-xs">
            <li className="flex items-center gap-x-2">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" className="size-4 shrink-0">
                <path d="M2.5 3A1.5 1.5 0 0 0 1 4.5v.793c.026.009.051.02.076.032L7.674 8.51c.206.1.446.1.652 0l6.598-3.185A.755.755 0 0 1 15 5.293V4.5A1.5 1.5 0 0 0 13.5 3h-11Z" />
                <path d="M15 6.954 8.978 9.86a2.25 2.25 0 0 1-1.956 0L1 6.954V11.5A1.5 1.5 0 0 0 2.5 13h11a1.5 1.5 0 0 0 1.5-1.5V6.954Z" />
              </svg>
              <a href="mailto:info@munowatch.com" className="hover:text-green-400">info@munowatch.com</a>
            </li>
            <li className="flex items-center gap-x-2">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-4 shrink-0 text-green-500">
                <path d="M8 16.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Z" />
                <path fillRule="evenodd" d="M4 4a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V4Zm4-1.5v.75c0 .414.336.75.75.75h2.5a.75.75 0 0 0 .75-.75V2.5h1A1.5 1.5 0 0 1 14.5 4v12a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 16V4A1.5 1.5 0 0 1 7 2.5h1Z" clipRule="evenodd" />
              </svg>
              <a href="https://wa.me/+256782970036" target="_blank" rel="noreferrer" className="hover:text-green-400">
                whatsapp +256 782-970-036
              </a>
            </li>
          </ul>
        </article>

        {/* Follow us */}
        <article>
          <p className="text-white font-bold pb-4">PLATFORM CURRENCY</p>
          <div className="text-xs space-y-2">
            <p className="text-green-400 font-bold">UGX (Uganda Shillings)</p>
            <p className="text-[11px] text-gray-400">
              Mobile Money (MTN &amp; Airtel) integration supported for VIP streaming access.
            </p>
          </div>
        </article>
      </div>
    </footer>
  );
};
