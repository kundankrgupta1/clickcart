import { CategoryAttributeField } from '../../database/entities/enums';

export interface SubcategorySeedDefinition {
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
  attributeSchema: CategoryAttributeField[];
}

export interface CategorySeedDefinition {
  name: string;
  slug: string;
  description: string;
  iconName: string;
  displayOrder: number;
  attributeSchema: CategoryAttributeField[];
  subcategories: SubcategorySeedDefinition[];
}

export const CORE_CATEGORIES: CategorySeedDefinition[] = [
  {
    name: 'Clothing',
    slug: 'clothing',
    description: 'Ethnic sarees, kurtas, everyday tees, tailored shirts, and denim.',
    iconName: 'Shirt',
    displayOrder: 1,
    attributeSchema: [
      { key: 'size', label: 'Size', type: 'select', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], required: true, variantAxis: true, group: 'Variant Options' },
      { key: 'color', label: 'Color', type: 'select', options: ['Black', 'White', 'Navy', 'Olive', 'Maroon', 'Gold'], required: true, variantAxis: true, group: 'Variant Options' },
      { key: 'fabric', label: 'Fabric & Material', type: 'text', required: true, placeholder: 'e.g., 100% Cotton', group: 'Specifications' },
      { key: 'careInstructions', label: 'Care Instructions', type: 'text', placeholder: 'e.g., Machine wash cold', group: 'Specifications' },
    ],
    subcategories: [
      {
        name: 'Sarees',
        slug: 'sarees',
        description: 'Silk, georgette, organza, and festive sarees with blouse pieces.',
        displayOrder: 1,
        attributeSchema: [
          { key: 'color', label: 'Color', type: 'select', options: ['Black', 'Crimson Red', 'Emerald Green', 'Royal Blue', 'Maroon', 'Mustard Gold', 'Blush Pink', 'Ivory'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'size', label: 'Length / Size', type: 'select', options: ['Free Size (5.5m + 0.8m Blouse)', 'Free Size (6.3m)'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'fabric', label: 'Saree Fabric', type: 'select', options: ['Georgette', 'Banarasi Silk', 'Kanjeevaram Silk', 'Cotton', 'Organza', 'Chiffon', 'Art Silk'], required: true, group: 'Specifications' },
          { key: 'blousePiece', label: 'Blouse Piece', type: 'select', options: ['Included (Unstitched 0.8m)', 'Included (Stitched)', 'Not Included'], required: true, group: 'Specifications' },
          { key: 'ornamentation', label: 'Work / Ornamentation', type: 'select', options: ['Sequinned', 'Embroidered', 'Zari Woven', 'Printed', 'Bandhani', 'Solid'], required: true, group: 'Specifications' },
          { key: 'border', label: 'Border Style', type: 'text', placeholder: 'e.g., Embellished Sequinned Border', group: 'Specifications' },
          { key: 'occasion', label: 'Occasion', type: 'select', options: ['Festive & Wedding', 'Party Wear', 'Daily / Office', 'Traditional'], required: true, group: 'Specifications' },
          { key: 'careInstructions', label: 'Wash Care', type: 'select', options: ['Dry Clean Only', 'Gentle Hand Wash', 'Machine Wash Cold'], required: true, group: 'Specifications' },
        ],
      },
      {
        name: 'T-Shirts & Polos',
        slug: 'tshirts-polos',
        description: 'Crew necks, oversized tees, and breathable cotton polos.',
        displayOrder: 2,
        attributeSchema: [
          { key: 'size', label: 'Size', type: 'select', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'color', label: 'Color', type: 'select', options: ['Obsidian Black', 'Crisp White', 'Navy Slate', 'Sage Olive', 'Heather Grey'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'fabric', label: 'Fabric & GSM', type: 'text', required: true, placeholder: 'e.g., 100% Combed Cotton (220 GSM)', group: 'Specifications' },
          { key: 'fit', label: 'Fit Profile', type: 'select', options: ['Regular', 'Slim', 'Relaxed', 'Oversized'], required: true, group: 'Specifications' },
          { key: 'neckType', label: 'Neck / Collar', type: 'select', options: ['Crew Neck', 'Polo Collar', 'V-Neck', 'Mandarin'], required: true, group: 'Specifications' },
          { key: 'sleeveLength', label: 'Sleeve Length', type: 'select', options: ['Half Sleeve', 'Full Sleeve', 'Sleeveless'], required: true, group: 'Specifications' },
          { key: 'careInstructions', label: 'Care Instructions', type: 'text', placeholder: 'Machine wash cold inside out', group: 'Specifications' },
        ],
      },
      {
        name: 'Shirts',
        slug: 'shirts',
        description: 'Formal dress shirts, linen button-downs, and overshirts.',
        displayOrder: 3,
        attributeSchema: [
          { key: 'size', label: 'Size', type: 'select', options: ['S (38)', 'M (40)', 'L (42)', 'XL (44)', 'XXL (46)'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'color', label: 'Color', type: 'select', options: ['Crisp White', 'Sky Blue', 'Navy Slate', 'Charcoal', 'Sage Olive'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'fabric', label: 'Fabric', type: 'text', required: true, placeholder: 'e.g., 100% European Linen / Supima Cotton', group: 'Specifications' },
          { key: 'fit', label: 'Fit Profile', type: 'select', options: ['Tailored Slim', 'Regular', 'Relaxed'], required: true, group: 'Specifications' },
          { key: 'collar', label: 'Collar Type', type: 'select', options: ['Spread Collar', 'Button-Down', 'Mandarin Collar', 'Cuban'], required: true, group: 'Specifications' },
          { key: 'sleeveLength', label: 'Sleeve Length', type: 'select', options: ['Full Sleeve', 'Half Sleeve'], required: true, group: 'Specifications' },
        ],
      },
      {
        name: 'Jeans & Trousers',
        slug: 'jeans-trousers',
        description: 'Selvedge denim, chinos, and tailored trousers by waist size.',
        displayOrder: 4,
        attributeSchema: [
          { key: 'waistSize', label: 'Waist Size', type: 'select', options: ['28', '30', '32', '34', '36', '38'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'color', label: 'Color / Wash', type: 'select', options: ['Indigo Dark', 'Mid Blue Wash', 'Black', 'Khaki Sand', 'Charcoal'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'fabric', label: 'Fabric & Stretch', type: 'text', required: true, placeholder: 'e.g., 98% Cotton, 2% Elastane (12 oz)', group: 'Specifications' },
          { key: 'fit', label: 'Fit', type: 'select', options: ['Slim', 'Straight', 'Tapered', 'Relaxed'], required: true, group: 'Specifications' },
          { key: 'rise', label: 'Waist Rise', type: 'select', options: ['Mid-Rise', 'High-Rise', 'Low-Rise'], required: true, group: 'Specifications' },
          { key: 'closure', label: 'Closure', type: 'select', options: ['Zip & Button', 'Button Fly', 'Drawstring'], group: 'Specifications' },
        ],
      },
      {
        name: 'Kurtas & Ethnic Wear',
        slug: 'kurtas-ethnic',
        description: 'Festive kurtas, kurta sets, and contemporary ethnic wear.',
        displayOrder: 5,
        attributeSchema: [
          { key: 'size', label: 'Size', type: 'select', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'color', label: 'Color', type: 'select', options: ['Ivory', 'Navy', 'Mustard', 'Emerald', 'Maroon', 'Black'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'fabric', label: 'Fabric', type: 'text', required: true, placeholder: 'e.g., Chanderi Silk Blend / Cotton Slub', group: 'Specifications' },
          { key: 'length', label: 'Length', type: 'select', options: ['Knee Length', 'Calf Length', 'Ankle Length'], required: true, group: 'Specifications' },
          { key: 'occasion', label: 'Occasion', type: 'select', options: ['Festive', 'Wedding', 'Casual'], required: true, group: 'Specifications' },
        ],
      },
    ],
  },
  {
    name: 'Electronics',
    slug: 'electronics',
    description: 'Mobiles, laptops, tablets, 4K TVs, and precision audio gear.',
    iconName: 'Cpu',
    displayOrder: 2,
    attributeSchema: [
      { key: 'color', label: 'Finish', type: 'select', options: ['Space Slate', 'Silver', 'Matte Black'], required: true, variantAxis: true, group: 'Configuration' },
      { key: 'warranty', label: 'Warranty', type: 'select', options: ['1 Year India Warranty', '2 Years Extended'], required: true, group: 'Support' },
    ],
    subcategories: [
      {
        name: 'Mobiles & Smartphones',
        slug: 'mobiles',
        description: '5G smartphones with flagship cameras and AMOLED displays.',
        displayOrder: 1,
        attributeSchema: [
          { key: 'ram', label: 'RAM', type: 'select', options: ['6 GB', '8 GB', '12 GB', '16 GB'], required: true, variantAxis: true, group: 'Memory & Storage' },
          { key: 'storage', label: 'Internal Storage', type: 'select', options: ['128 GB', '256 GB', '512 GB', '1 TB'], required: true, variantAxis: true, group: 'Memory & Storage' },
          { key: 'color', label: 'Color', type: 'select', options: ['Obsidian Black', 'Titanium Silver', 'Midnight Blue', 'Emerald'], required: true, variantAxis: true, group: 'Appearance' },
          { key: 'displaySize', label: 'Display Size & Type', type: 'text', required: true, placeholder: 'e.g., 6.7" LTPO AMOLED 120Hz', group: 'Display' },
          { key: 'processor', label: 'Processor', type: 'text', required: true, placeholder: 'e.g., Snapdragon 8 Elite', group: 'Performance' },
          { key: 'rearCamera', label: 'Rear Camera', type: 'text', required: true, placeholder: 'e.g., 50MP OIS + 48MP Ultrawide + 50MP Telephoto', group: 'Camera' },
          { key: 'batteryMah', label: 'Battery Capacity (mAh)', type: 'number', required: true, placeholder: '5000', group: 'Battery' },
          { key: 'operatingSystem', label: 'Operating System', type: 'select', options: ['Android 15', 'iOS 18'], required: true, group: 'Software' },
          { key: 'warranty', label: 'Manufacturer Warranty', type: 'select', options: ['1 Year India Warranty', '2 Years Care+'], required: true, group: 'Warranty' },
        ],
      },
      {
        name: 'Laptops & Tablets',
        slug: 'laptops-tablets',
        description: 'Workstations, ultrabooks, and pro tablets.',
        displayOrder: 2,
        attributeSchema: [
          { key: 'ram', label: 'Memory (RAM)', type: 'select', options: ['8 GB', '16 GB', '32 GB', '64 GB'], required: true, variantAxis: true, group: 'Configuration' },
          { key: 'storage', label: 'SSD Storage', type: 'select', options: ['256 GB', '512 GB', '1 TB', '2 TB'], required: true, variantAxis: true, group: 'Configuration' },
          { key: 'color', label: 'Finish', type: 'select', options: ['Space Slate', 'Silver Aluminum', 'Matte Black'], required: true, variantAxis: true, group: 'Configuration' },
          { key: 'processor', label: 'Processor / Chipset', type: 'text', required: true, placeholder: 'e.g., 12-Core ARM64 / Core Ultra 7', group: 'Hardware' },
          { key: 'screenSize', label: 'Screen Size', type: 'text', required: true, placeholder: 'e.g., 14.2" 3K Tandem OLED (120Hz)', group: 'Display' },
          { key: 'batteryLife', label: 'Battery Life', type: 'text', placeholder: 'e.g., Up to 18 hours', group: 'Hardware' },
          { key: 'connectivity', label: 'Ports & Wireless', type: 'text', placeholder: 'e.g., Thunderbolt 4, HDMI 2.1, Wi-Fi 7', group: 'Hardware' },
          { key: 'warranty', label: 'Manufacturer Warranty', type: 'select', options: ['1 Year Onsite', '2 Years Global', '3 Years Pro Care'], required: true, group: 'Warranty' },
        ],
      },
      {
        name: 'Televisions',
        slug: 'televisions',
        description: '4K QLED, OLED, and Smart Google TVs by screen size.',
        displayOrder: 3,
        attributeSchema: [
          { key: 'screenSize', label: 'Screen Size', type: 'select', options: ['32 Inch', '43 Inch', '50 Inch', '55 Inch', '65 Inch', '75 Inch'], required: true, variantAxis: true, group: 'Display Variant' },
          { key: 'finish', label: 'Bezel Finish', type: 'select', options: ['Bezel-Less Black', 'Brushed Titanium'], required: true, variantAxis: true, group: 'Display Variant' },
          { key: 'resolution', label: 'Resolution', type: 'select', options: ['4K Ultra HD (3840x2160)', 'Full HD (1920x1080)', 'HD Ready', '8K UHD'], required: true, group: 'Display' },
          { key: 'panelType', label: 'Panel Technology', type: 'select', options: ['OLED', 'QLED', 'Mini-LED', 'LED'], required: true, group: 'Display' },
          { key: 'refreshRate', label: 'Refresh Rate', type: 'select', options: ['60 Hz', '120 Hz', '144 Hz'], required: true, group: 'Display' },
          { key: 'smartOs', label: 'Smart TV OS', type: 'select', options: ['Google TV', 'WebOS', 'Tizen', 'Fire TV'], required: true, group: 'Features' },
          { key: 'audioOutput', label: 'Speaker Output', type: 'text', placeholder: 'e.g., 40W Dolby Atmos', group: 'Audio' },
          { key: 'warranty', label: 'Warranty', type: 'select', options: ['1 Year Comprehensive', '2 Years Panel Warranty'], required: true, group: 'Warranty' },
        ],
      },
      {
        name: 'Audio & Headphones',
        slug: 'audio-headphones',
        description: 'ANC headphones, TWS earbuds, and studio speakers.',
        displayOrder: 4,
        attributeSchema: [
          { key: 'color', label: 'Color', type: 'select', options: ['Matte Black', 'Midnight Blue', 'Sandstone', 'Silver'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'formFactor', label: 'Form Factor', type: 'select', options: ['Over-Ear Wireless', 'TWS Earbuds', 'In-Ear Monitor', 'Soundbar'], required: true, group: 'Specifications' },
          { key: 'anc', label: 'Active Noise Cancellation (ANC)', type: 'boolean', group: 'Specifications' },
          { key: 'batteryLife', label: 'Playback Battery Life', type: 'text', required: true, placeholder: 'e.g., Up to 40 hours', group: 'Specifications' },
          { key: 'bluetoothVersion', label: 'Bluetooth Version', type: 'text', placeholder: 'e.g., Bluetooth 5.4 Multipoint', group: 'Specifications' },
          { key: 'warranty', label: 'Warranty', type: 'select', options: ['1 Year Brand Warranty', '2 Years Brand Warranty'], required: true, group: 'Warranty' },
        ],
      },
    ],
  },
  {
    name: 'Cosmetics',
    slug: 'cosmetics',
    description: 'Dermatologist-tested skincare, clean makeup, and fine fragrances.',
    iconName: 'Sparkles',
    displayOrder: 3,
    attributeSchema: [
      { key: 'volume', label: 'Volume', type: 'select', options: ['30 ml', '50 ml', '100 ml'], required: true, variantAxis: true, group: 'Variant Options' },
      { key: 'ingredients', label: 'Ingredients', type: 'textarea', required: true, group: 'Formulation' },
    ],
    subcategories: [
      {
        name: 'Skincare & Serums',
        slug: 'skincare-serums',
        description: 'Face serums, moisturizers, sunscreens, and barrier creams.',
        displayOrder: 1,
        attributeSchema: [
          { key: 'volume', label: 'Pack Volume', type: 'select', options: ['15 ml', '30 ml', '50 ml', '100 ml'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'skinType', label: 'Suitable Skin Type', type: 'select', options: ['All Skin Types', 'Dry & Sensitive', 'Oily & Combination', 'Acne-Prone'], required: true, group: 'Formulation' },
          { key: 'ingredients', label: 'Key Active Ingredients', type: 'textarea', required: true, placeholder: 'e.g., 5% Niacinamide, Ceramide NP, Hyaluronic Acid', group: 'Formulation' },
          { key: 'fragranceFree', label: 'Fragrance-Free', type: 'boolean', group: 'Safety' },
          { key: 'crueltyFree', label: 'Cruelty-Free Certified', type: 'boolean', group: 'Safety' },
          { key: 'shelfLifeMonths', label: 'Shelf Life (Months)', type: 'number', placeholder: '24', group: 'Safety' },
        ],
      },
      {
        name: 'Makeup & Lipsticks',
        slug: 'makeup-lipsticks',
        description: 'Lipsticks, foundations, concealers, and tints.',
        displayOrder: 2,
        attributeSchema: [
          { key: 'shade', label: 'Shade', type: 'select', options: ['Ruby Matte', 'Nude Rose', 'Warm Beige', 'Caramel Bronze', 'Berry Wine'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'finish', label: 'Finish', type: 'select', options: ['Matte', 'Satin', 'Dewy', 'Sheer Gloss'], required: true, group: 'Formulation' },
          { key: 'ingredients', label: 'Key Ingredients', type: 'textarea', required: true, placeholder: 'e.g., Jojoba Esters, Vitamin E, Shea Butter', group: 'Formulation' },
          { key: 'crueltyFree', label: 'Cruelty-Free Certified', type: 'boolean', group: 'Safety' },
          { key: 'shelfLifeMonths', label: 'Shelf Life (Months)', type: 'number', placeholder: '24', group: 'Safety' },
        ],
      },
      {
        name: 'Fragrances & Perfumes',
        slug: 'fragrances',
        description: 'Eau de Parfum, mists, and artisanal attars.',
        displayOrder: 3,
        attributeSchema: [
          { key: 'volume', label: 'Bottle Size', type: 'select', options: ['30 ml', '50 ml', '100 ml'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'concentration', label: 'Concentration', type: 'select', options: ['Eau de Parfum (EDP)', 'Eau de Toilette (EDT)', 'Extrait de Parfum'], required: true, group: 'Notes' },
          { key: 'fragranceNotes', label: 'Top, Heart & Base Notes', type: 'textarea', required: true, placeholder: 'e.g., Bergamot, Cedarwood, Vetiver, White Musk', group: 'Notes' },
        ],
      },
    ],
  },
  {
    name: 'Home & Decor',
    slug: 'home-decor',
    description: 'Home decor, furnishings, kitchen appliances, and cookware.',
    iconName: 'Lamp',
    displayOrder: 4,
    attributeSchema: [
      { key: 'finish', label: 'Finish / Color', type: 'select', options: ['Natural', 'White', 'Black', 'Steel', 'Gold'], required: true, variantAxis: true, group: 'Variant Options' },
      { key: 'material', label: 'Material', type: 'text', required: true, group: 'Technical Specs' },
    ],
    subcategories: [
      {
        name: 'Decor & Furnishings',
        slug: 'decor-furnishings',
        description: 'Lamps, wall art, cushions, vases, and soft furnishings.',
        displayOrder: 1,
        attributeSchema: [
          { key: 'color', label: 'Color / Finish', type: 'select', options: ['Natural', 'White', 'Black', 'Gold', 'Multicolor'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'size', label: 'Size', type: 'select', options: ['Small', 'Medium', 'Large'], variantAxis: true, group: 'Variant Options' },
          { key: 'material', label: 'Material', type: 'text', required: true, placeholder: 'e.g., Mango Wood, Ceramic, Cotton', group: 'Specifications' },
          { key: 'dimensions', label: 'Dimensions', type: 'text', placeholder: 'e.g., 30 x 30 x 45 cm', group: 'Specifications' },
          { key: 'room', label: 'Room', type: 'select', options: ['Living Room', 'Bedroom', 'Dining', 'Kitchen', 'Bathroom', 'Outdoor'], group: 'Specifications' },
        ],
      },
      {
        name: 'Kitchen Appliances',
        slug: 'kitchen-appliances',
        description: 'Kettles, espresso brewers, air fryers, and mixers.',
        displayOrder: 2,
        attributeSchema: [
          { key: 'finish', label: 'Finish / Color', type: 'select', options: ['Matte Black', 'Ceramic White', 'Brushed Steel'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'capacity', label: 'Capacity', type: 'select', options: ['0.8 Liter', '1.0 Liter', '1.5 Liter', '4.5 Liter'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'material', label: 'Body Material', type: 'text', required: true, placeholder: 'e.g., 304 Stainless Steel', group: 'Technical Specs' },
          { key: 'wattage', label: 'Power & Voltage', type: 'text', required: true, placeholder: 'e.g., 1200W (230V AC India)', group: 'Technical Specs' },
          { key: 'warranty', label: 'Warranty', type: 'text', required: true, placeholder: 'e.g., 2 Years Replacement Warranty', group: 'Care' },
        ],
      },
      {
        name: 'Cookware & Dining',
        slug: 'cookware-dining',
        description: 'Tri-ply pans, cast-iron skillets, and dinnerware.',
        displayOrder: 3,
        attributeSchema: [
          { key: 'size', label: 'Size / Set', type: 'select', options: ['20 cm', '24 cm', '28 cm', 'Set of 6'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'finish', label: 'Finish', type: 'select', options: ['Mirror Steel', 'Seasoned Cast Iron', 'Matte Ceramic'], required: true, variantAxis: true, group: 'Variant Options' },
          { key: 'material', label: 'Material', type: 'text', required: true, placeholder: 'e.g., 3-Ply Stainless Steel', group: 'Specifications' },
          { key: 'inductionCompatible', label: 'Induction Compatible', type: 'boolean', group: 'Compatibility' },
          { key: 'dishwasherSafe', label: 'Dishwasher Safe', type: 'boolean', group: 'Care' },
        ],
      },
    ],
  },
  {
    name: 'Books',
    slug: 'books',
    description: 'Engineering handbooks, literature, and illustrated monographs.',
    iconName: 'BookOpen',
    displayOrder: 5,
    attributeSchema: [
      { key: 'format', label: 'Binding', type: 'select', options: ['Hardcover', 'Paperback'], required: true, variantAxis: true, group: 'Edition' },
      { key: 'author', label: 'Author', type: 'text', required: true, group: 'Bibliographic' },
      { key: 'isbn', label: 'ISBN-13', type: 'text', required: true, group: 'Bibliographic' },
      { key: 'pages', label: 'Pages', type: 'number', required: true, group: 'Bibliographic' },
    ],
    subcategories: [
      {
        name: 'Engineering & Academic',
        slug: 'engineering-academic',
        description: 'Software architecture, textbooks, and exam guides.',
        displayOrder: 1,
        attributeSchema: [
          { key: 'format', label: 'Binding / Format', type: 'select', options: ['Hardcover', 'Paperback', 'Collector Clothbound'], required: true, variantAxis: true, group: 'Edition' },
          { key: 'author', label: 'Author(s)', type: 'text', required: true, placeholder: 'e.g., Martin Kleppmann', group: 'Bibliographic' },
          { key: 'isbn', label: 'ISBN-13', type: 'text', required: true, placeholder: 'e.g., 978-1-4493-7332-0', group: 'Bibliographic' },
          { key: 'pages', label: 'Page Count', type: 'number', required: true, placeholder: '540', group: 'Bibliographic' },
          { key: 'publisher', label: 'Publisher', type: 'text', required: true, placeholder: 'e.g., O’Reilly / Monograph Press', group: 'Bibliographic' },
          { key: 'language', label: 'Language', type: 'select', options: ['English', 'Hindi', 'Tamil', 'Bengali', 'Marathi'], required: true, group: 'Bibliographic' },
        ],
      },
      {
        name: 'Fiction & Literature',
        slug: 'fiction-literature',
        description: 'Novels, biographies, and bestselling non-fiction.',
        displayOrder: 2,
        attributeSchema: [
          { key: 'format', label: 'Binding / Format', type: 'select', options: ['Paperback', 'Hardcover', 'Signed Edition'], required: true, variantAxis: true, group: 'Edition' },
          { key: 'author', label: 'Author', type: 'text', required: true, placeholder: 'Author full name', group: 'Bibliographic' },
          { key: 'isbn', label: 'ISBN-13', type: 'text', required: true, placeholder: '978-...', group: 'Bibliographic' },
          { key: 'pages', label: 'Page Count', type: 'number', required: true, placeholder: '320', group: 'Bibliographic' },
          { key: 'genre', label: 'Genre', type: 'select', options: ['Literary Fiction', 'Sci-Fi & Fantasy', 'Mystery & Thriller', 'Biography & Memoir', 'Self-Help'], required: true, group: 'Bibliographic' },
          { key: 'language', label: 'Language', type: 'select', options: ['English', 'Hindi', 'Tamil', 'Malayalam', 'Marathi'], required: true, group: 'Bibliographic' },
        ],
      },
    ],
  },
];
